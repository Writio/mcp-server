/**
 * Writio MCP Server — Stateless HTTP Transport
 *
 * Vercel-compatible serverless handler for Smithery and other HTTP MCP clients.
 * Each request creates a fresh MCP server instance (stateless).
 *
 * The WRITIO_API_TOKEN is extracted from the Authorization header
 * sent by the MCP client (via Smithery gateway).
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { WritioAPIClient } from "./api-client.js";
import { IncomingMessage, ServerResponse } from "node:http";

const API_URL = process.env.WRITIO_API_URL || "https://app.writio.ai";

/**
 * Register all Writio tools on the given MCP server instance.
 */
function registerTools(server: McpServer, client: WritioAPIClient) {
  // ── Content Creation ──────────────────────────────────────

  server.tool(
    "create_draft",
    "Create a new LinkedIn post draft in Writio. Returns the draft ID which can be used to schedule it later.",
    {
      content: z.string().describe("The full text content of the LinkedIn post"),
      industry: z.string().optional().describe("Industry context (e.g. 'tech', 'finance', 'marketing')"),
      tone: z.string().optional().describe("Writing tone (e.g. 'professional', 'conversational', 'motivational')"),
    },
    async ({ content, industry, tone }) => {
      const result = await client.createDraft({ content, industry, tone });
      return {
        content: [{ type: "text" as const, text: `Draft created successfully.\n\nPost ID: ${result.postId}\nDraft count: ${result.draftCount}\n\nYou can now schedule this draft using the schedule_post tool with the post ID.` }],
      };
    }
  );

  server.tool(
    "generate_hooks",
    "Generate attention-grabbing LinkedIn hook/opening lines for a given topic. Returns 5 hooks with quality scores.",
    {
      topic: z.string().describe("The topic or subject for the hooks"),
      levers: z.array(z.string()).optional().describe("Persuasion levers: specific_numbers, story_based, negativity_bias, credibility_jacking, trend_jacking"),
    },
    async ({ topic, levers }) => {
      const result = await client.generateHooks(topic, levers);
      const hooksList = result.hooks.map((h, i) => {
        let line = `${i + 1}. ${h.text}`;
        if (h.analysis) line += `\n   Score: ${h.analysis.overall_score}/5`;
        return line;
      }).join("\n\n");
      return { content: [{ type: "text" as const, text: `Generated ${result.hooks.length} hooks for "${topic}":\n\n${hooksList}` }] };
    }
  );

  server.tool(
    "generate_hashtags",
    "Generate relevant LinkedIn hashtags for a post description. Returns 20-30 hashtags optimized for reach.",
    { description: z.string().describe("Description of your LinkedIn post content") },
    async ({ description }) => {
      const result = await client.generateHashtags(description);
      return { content: [{ type: "text" as const, text: `Generated ${result.hashtags.length} hashtags:\n\n${result.hashtags.join(" ")}` }] };
    }
  );

  server.tool(
    "generate_carousel",
    "Generate a complete LinkedIn carousel structure with AI. Returns intro, content sections, and outro slides. Pro feature.",
    {
      topic: z.string().describe("The topic for the carousel"),
      sections: z.number().optional().describe("Number of content sections (default: 3)"),
    },
    async ({ topic, sections }) => {
      const result = await client.generateCarousel(topic, sections);
      let text = `Carousel generated for "${topic}":\n\n`;
      text += `**Intro Slide**\n  Title: ${result.intro.title}\n  Subtitle: ${result.intro.description}\n\n`;
      result.sections.forEach((s, i) => { text += `**Slide ${i + 2}**\n  Title: ${s.title}\n  Body: ${s.text}\n\n`; });
      text += `**CTA Slide**\n  Title: ${result.outro.title}\n  Body: ${result.outro.description}`;
      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.tool(
    "enhance_post",
    "Remix/rewrite a LinkedIn post to improve it. Applies tone, style, and formatting improvements.",
    {
      postContent: z.string().describe("The original post content to enhance"),
      industry: z.string().optional().describe("Industry context"),
      tone: z.string().optional().describe("Target tone"),
      preset: z.string().optional().describe("Enhancement preset: 'improve', 'shorten', 'expand', 'hook', 'cta'"),
      useEmojis: z.boolean().optional().describe("Whether to include emojis (default: false)"),
      includeHashtags: z.boolean().optional().describe("Whether to append hashtags (default: false)"),
    },
    async (input) => {
      const result = await client.enhancePost(input);
      return { content: [{ type: "text" as const, text: `Enhanced post:\n\n${result.content}` }] };
    }
  );

  server.tool(
    "get_post_feedback",
    "Get AI-powered feedback and suggestions on a LinkedIn post draft.",
    {
      content: z.string().describe("The post content to analyze"),
      industry: z.string().optional().describe("Industry context"),
      tone: z.string().optional().describe("Intended tone"),
      hasMedia: z.boolean().optional().describe("Whether the post will include an image or video"),
    },
    async ({ content, industry, tone, hasMedia }) => {
      const result = await client.getPostFeedback({ content, industry, tone, hasMedia });
      const feedback = result.suggestions.map((s) => `[${s.priority.toUpperCase()}] ${s.category}: ${s.suggestion}`).join("\n");
      return { content: [{ type: "text" as const, text: `Post Feedback (${result.suggestions.length} suggestions):\n\n${feedback}` }] };
    }
  );

  // ── Post Management ───────────────────────────────────────

  server.tool(
    "list_posts",
    "List your LinkedIn posts in Writio. Filter by status: draft, scheduled, or published.",
    { status: z.enum(["draft", "scheduled", "published"]).optional().describe("Filter by post status") },
    async ({ status }) => {
      const result = await client.listPosts(status);
      if (result.posts.length === 0) return { content: [{ type: "text" as const, text: `No ${status || ""} posts found.` }] };
      const list = result.posts.map((p) => {
        const preview = (p.content || "").substring(0, 120) + ((p.content || "").length > 120 ? "..." : "");
        return `- [${p.status || "unknown"}] ${p.id}\n  ${preview}\n  Created: ${p.created_at || "N/A"}`;
      }).join("\n\n");
      return { content: [{ type: "text" as const, text: `Found ${result.posts.length} posts:\n\n${list}` }] };
    }
  );

  server.tool(
    "get_post",
    "Get the full details of a specific post by ID.",
    { postId: z.string().describe("The post ID") },
    async ({ postId }) => {
      const result = await client.getPost(postId);
      const p = result.post;
      return { content: [{ type: "text" as const, text: `Post ${p.id}:\n\nStatus: ${p.status}\nIndustry: ${p.industry || "N/A"}\nTone: ${p.tone || "N/A"}\nMedia: ${p.media_type || "none"}\nCreated: ${p.created_at}\nUpdated: ${p.updated_at}\n\nContent:\n${p.content || "(empty)"}` }] };
    }
  );

  // ── Scheduling & Queue ────────────────────────────────────

  server.tool(
    "schedule_post",
    "Schedule a post to be published on LinkedIn at the next available time slot.",
    {
      content: z.string().optional().describe("Post content (required if postId not provided)"),
      postId: z.string().optional().describe("Existing post/draft ID to schedule"),
      industry: z.string().optional().describe("Industry context"),
      tone: z.string().optional().describe("Writing tone"),
    },
    async ({ content, postId, industry, tone }) => {
      if (!content && !postId) return { content: [{ type: "text" as const, text: "Error: Either 'content' or 'postId' must be provided." }], isError: true };
      const input: Record<string, string | undefined> = {};
      if (content) input.content = content;
      if (postId) input.postId = postId;
      if (industry) input.industry = industry;
      if (tone) input.tone = tone;
      const result = await client.schedulePost(input as any);
      return { content: [{ type: "text" as const, text: `Post scheduled successfully!\n\nQueue Entry ID: ${result.queueEntryId}\nScheduled for: ${result.scheduledTime}` }] };
    }
  );

  server.tool("post_now", "Immediately publish a post to LinkedIn.", { postId: z.string().describe("The post ID to publish") }, async ({ postId }) => {
    await client.postNow(postId);
    return { content: [{ type: "text" as const, text: `Post ${postId} has been published to LinkedIn.` }] };
  });

  server.tool(
    "list_queue",
    "List your upcoming scheduled posts in the queue.",
    { status: z.string().optional().describe("Filter by status"), limit: z.number().optional().describe("Max entries to return (default: 50)") },
    async ({ status, limit }) => {
      const result = await client.listQueueEntries(status, limit);
      if (result.queueEntries.length === 0) return { content: [{ type: "text" as const, text: "Your queue is empty." }] };
      const list = result.queueEntries.map((e) => {
        const preview = (e.posts?.content || "").substring(0, 100) + ((e.posts?.content || "").length > 100 ? "..." : "");
        return `- [${e.status || "pending"}] Scheduled: ${e.scheduled_datetime}\n  ${preview}`;
      }).join("\n\n");
      return { content: [{ type: "text" as const, text: `Queue (${result.queueEntries.length} entries):\n\n${list}` }] };
    }
  );

  server.tool("get_next_slot", "Get the next available posting time slot.", {}, async () => {
    const result = await client.getNextSlot();
    return { content: [{ type: "text" as const, text: `Next available slot: ${result.nextSlot.datetime}\nFuture slots: ${result.futureCount}` }] };
  });

  server.tool("get_schedule", "Get your weekly posting schedule.", {}, async () => {
    const result = await client.getSchedule();
    if (result.schedule.length === 0) return { content: [{ type: "text" as const, text: "No posting schedule configured." }] };
    const slots = result.schedule.map((s) => `  ${s.day} at ${s.time}`).join("\n");
    return { content: [{ type: "text" as const, text: `Your posting schedule (${result.schedule.length} slots):\n\n${slots}` }] };
  });

  server.tool("retry_failed_post", "Retry a failed scheduled post.", { queueEntryId: z.string().describe("The queue entry ID") }, async ({ queueEntryId }) => {
    await client.retryFailedPost(queueEntryId);
    return { content: [{ type: "text" as const, text: `Failed post ${queueEntryId} has been requeued.` }] };
  });

  // ── Analytics ─────────────────────────────────────────────

  server.tool("get_dashboard", "Get your Writio dashboard overview.", {}, async () => {
    const [analytics, usage, connection] = await Promise.all([
      client.getAnalytics().catch(() => null),
      client.getUsage().catch(() => null),
      client.getLinkedInConnection().catch(() => null),
    ]);
    let text = "Dashboard Overview:\n\n";
    if (analytics) text += `Posts: ${analytics.totalPosts} total, ${analytics.queuedPosts} queued\n`;
    if (usage) text += `Tier: ${usage.tier}\nUsage: ${JSON.stringify(usage.usage)}\nLimits: ${JSON.stringify(usage.limits)}\n`;
    if (connection) text += `LinkedIn: ${connection.connected ? "Connected" : "Not connected"}\n`;
    return { content: [{ type: "text" as const, text }] };
  });

  server.tool("get_analytics", "Get detailed LinkedIn post analytics.", {}, async () => {
    const result = await client.getCommunityAnalytics();
    const a = result.aggregates;
    let text = `LinkedIn Analytics (last ${result.days} days):\n\n`;
    text += `Impressions: ${a.impressions.toLocaleString()}\nLikes: ${a.likes.toLocaleString()}\nComments: ${a.comments.toLocaleString()}\nReshares: ${a.reshares.toLocaleString()}\nEngagement Rate: ${(a.engagementRate * 100).toFixed(2)}%\n`;
    if (result.heatmap?.bestSlots?.length) {
      const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      text += `\nBest Posting Times:\n`;
      result.heatmap.bestSlots.slice(0, 5).forEach((s) => { text += `  ${days[s.day]} at ${s.hour}:00 (score: ${s.score.toFixed(1)})\n`; });
    }
    return { content: [{ type: "text" as const, text }] };
  });

  server.tool("get_followers", "Get your current LinkedIn follower count.", {}, async () => {
    const result = await client.getFollowerCount();
    return { content: [{ type: "text" as const, text: `LinkedIn followers: ${result.count.toLocaleString()}\nLast updated: ${result.timestamp}` }] };
  });

  server.tool("get_usage", "Get your Writio usage stats and tier limits.", {}, async () => {
    const result = await client.getUsage();
    let text = `Account Tier: ${result.tier}\n\nUsage:\n`;
    for (const [key, value] of Object.entries(result.usage)) text += `  ${key}: ${value}\n`;
    text += `\nLimits:\n`;
    for (const [key, value] of Object.entries(result.limits)) text += `  ${key}: ${value}\n`;
    return { content: [{ type: "text" as const, text }] };
  });

  // ── Inspirations ──────────────────────────────────────────

  server.tool("get_inspirations", "Get curated content inspirations — news-based LinkedIn post ideas.", {}, async () => {
    const result = await client.getInspirations();
    if (result.inspirations.length === 0) return { content: [{ type: "text" as const, text: "No inspirations available." }] };
    const list = result.inspirations.map((ins) => `- **${ins.title}**\n  ${ins.summary}\n  Angle: ${ins.angle}\n  ID: ${ins.id}`).join("\n\n");
    return { content: [{ type: "text" as const, text: `Inspirations (${result.inspirations.length}):\n\n${list}\n\nUse 'use_inspiration_as_draft' with an ID to turn one into a draft.` }] };
  });

  server.tool("use_inspiration_as_draft", "Convert an inspiration into a LinkedIn post draft.", { inspirationId: z.string().describe("The inspiration ID") }, async ({ inspirationId }) => {
    const result = await client.useInspirationAsDraft(inspirationId);
    return { content: [{ type: "text" as const, text: `Inspiration converted to draft.\n\nDraft ID: ${result.draftId}` }] };
  });

  // ── Organizations ─────────────────────────────────────────

  server.tool("list_organizations", "List LinkedIn organizations (company pages) you can post as.", { refresh: z.boolean().optional().describe("Force refresh from LinkedIn API") }, async ({ refresh }) => {
    const result = await client.getLinkedInOrgs(refresh);
    if (result.organizations.length === 0) return { content: [{ type: "text" as const, text: "No LinkedIn organizations found." }] };
    const list = result.organizations.map((org) => `- ${org.orgName} (ID: ${org.orgId})${org.orgVanityName ? `\n  URL: linkedin.com/company/${org.orgVanityName}` : ""}`).join("\n\n");
    return { content: [{ type: "text" as const, text: `Your LinkedIn organizations (${result.organizations.length})${result.cached ? " [cached]" : ""}:\n\n${list}` }] };
  });

  server.tool(
    "get_org_analytics",
    "Get analytics for a LinkedIn company page.",
    { orgId: z.string().describe("LinkedIn organization ID"), days: z.number().optional().describe("Days to look back (default: 30)") },
    async ({ orgId, days }) => {
      const result = await client.getOrgAnalytics(orgId, days);
      let text = `Organization Analytics (${result.orgId}, last ${result.days} days):\n\n`;
      if (result.shareStats) {
        const s = result.shareStats;
        text += `Impressions: ${s.uniqueImpressionsCount.toLocaleString()}\nShares: ${s.shareCount.toLocaleString()}\nClicks: ${s.clickCount.toLocaleString()}\nLikes: ${s.likeCount.toLocaleString()}\nComments: ${s.commentCount.toLocaleString()}\nEngagement: ${(s.engagement * 100).toFixed(2)}%\n\n`;
      }
      if (result.followerStats) {
        const f = result.followerStats;
        text += `Followers: ${f.totalFollowerCount.toLocaleString()} (${f.organicFollowerCount.toLocaleString()} organic, ${f.paidFollowerCount.toLocaleString()} paid)\n`;
      }
      return { content: [{ type: "text" as const, text }] };
    }
  );
}

/**
 * Create a fresh MCP server + client for a given API token.
 */
function createServerForToken(token: string) {
  const client = new WritioAPIClient(API_URL, token);
  const server = new McpServer({ name: "writio", version: "0.1.1" });
  registerTools(server, client);
  return server;
}

/**
 * Handle an incoming HTTP MCP request (Vercel/Node.js compatible).
 */
export async function handleMCPRequest(req: IncomingMessage, res: ServerResponse) {
  // CORS headers
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, mcp-session-id");
  res.setHeader("Access-Control-Expose-Headers", "mcp-session-id");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  // Extract token from Authorization header
  const authHeader = req.headers["authorization"] || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();

  if (!token) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Missing Authorization header. Provide a Bearer token from Writio > Settings > API Access." }));
    return;
  }

  // Create a fresh stateless server for this request
  const server = createServerForToken(token);

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless — no sessions
  });

  await server.connect(transport);

  // Parse body if not already parsed
  if (!(req as any).body) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    }
    (req as any).body = JSON.parse(Buffer.concat(chunks).toString());
  }

  await transport.handleRequest(req, res, (req as any).body);
}

// ── Standalone HTTP server (for local testing) ──────────────
if (process.env.MCP_HTTP === "1") {
  const http = await import("node:http");
  const PORT = parseInt(process.env.PORT || "3001", 10);
  const httpServer = http.createServer(handleMCPRequest);
  httpServer.listen(PORT, () => {
    console.error(`Writio MCP HTTP server running on http://localhost:${PORT}`);
  });
}
