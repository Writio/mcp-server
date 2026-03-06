/**
 * Vercel Serverless Function — MCP endpoint
 *
 * Route: POST /api/mcp
 * Stateless HTTP MCP server for Smithery and other HTTP-based MCP clients.
 */

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { WritioAPIClient } from "../src/api-client.js";

const API_URL = process.env.WRITIO_API_URL || "https://app.writio.ai";

// Shared annotation presets
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const READ_ONLY_EXTERNAL = { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true };
const READ_ONLY_IDEMPOTENT_EXTERNAL = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const WRITE_EXTERNAL = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };

function registerTools(server: McpServer, client: WritioAPIClient) {
  // ──────────────────────────────────────────────────────────────
  //  Content Creation Tools
  // ──────────────────────────────────────────────────────────────

  server.tool(
    "create_draft",
    "Create a new LinkedIn post draft in Writio. Returns the draft ID which can be used to schedule it later with schedule_post.",
    {
      content: z.string().describe("The full text content of the LinkedIn post. Supports line breaks, emojis, and hashtags."),
      industry: z.string().optional().describe("Industry context for AI optimization (e.g. 'tech', 'finance', 'marketing', 'healthcare', 'education')."),
      tone: z.string().optional().describe("Writing tone for AI suggestions (e.g. 'professional', 'conversational', 'motivational', 'witty', 'inspirational')."),
      posting_as: z.enum(["personal", "organization"]).optional().describe("Who to post as: 'personal' for your profile, 'organization' for a company page. Defaults to 'personal'."),
      org_id: z.string().optional().describe("LinkedIn organization ID when posting_as is 'organization'. Get available org IDs using the list_organizations tool first."),
    },
    { title: "Create Draft", ...WRITE_EXTERNAL },
    async ({ content, industry, tone, posting_as, org_id }) => {
      const result = await client.createDraft({ content, industry, tone });
      let text = `Draft created successfully.\n\nPost ID: ${result.postId}\nDraft count: ${result.draftCount}`;
      if (posting_as === "organization" && org_id) {
        text += `\nPosting as: Organization (${org_id})`;
      } else {
        text += `\nPosting as: Personal profile`;
      }
      text += `\n\nYou can now schedule this draft using the schedule_post tool with the post ID.`;
      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.tool(
    "generate_hooks",
    "Generate 5 attention-grabbing LinkedIn hook/opening lines for a given topic. Each hook is scored on persuasion quality (1-5). Use these as the first line of your LinkedIn post to maximize impressions.",
    {
      topic: z.string().describe("The topic or subject for hook generation (e.g. '5 tools to boost productivity', 'lessons from failing at my startup', 'AI trends in 2026')."),
      levers: z.array(z.string()).optional().describe("Persuasion levers to emphasize in generated hooks. Options: 'specific_numbers' (data/stats), 'story_based' (personal narrative), 'negativity_bias' (contrarian/warning), 'credibility_jacking' (authority reference), 'trend_jacking' (timely/trending topics)."),
    },
    { title: "Generate Hooks", ...READ_ONLY_EXTERNAL },
    async ({ topic, levers }) => {
      const result = await client.generateHooks(topic, levers);
      const list = result.hooks.map((h, i) => `${i + 1}. ${h.text}${h.analysis ? ` (${h.analysis.overall_score}/5)` : ""}`).join("\n");
      return { content: [{ type: "text" as const, text: `Hooks for "${topic}":\n\n${list}` }] };
    }
  );

  server.tool(
    "generate_hashtags",
    "Generate 20-30 relevant LinkedIn hashtags optimized for reach and discoverability based on your post content description.",
    {
      description: z.string().describe("A brief description of your LinkedIn post content, used to generate relevant hashtags (e.g. 'a post about remote work productivity tips for software engineers')."),
    },
    { title: "Generate Hashtags", ...READ_ONLY_EXTERNAL },
    async ({ description }) => {
      const result = await client.generateHashtags(description);
      return { content: [{ type: "text" as const, text: `Generated ${result.hashtags.length} hashtags:\n\n${result.hashtags.join(" ")}` }] };
    }
  );

  server.tool(
    "generate_carousel",
    "Generate a complete LinkedIn carousel/document structure with AI. Returns intro slide, content slides, and a CTA outro slide. Pro feature — requires Writio Pro subscription.",
    {
      topic: z.string().describe("The topic for the carousel (e.g. '5 tips to grow on LinkedIn', '10 mistakes new managers make', 'How to land a remote job in 2026')."),
      sections: z.number().optional().describe("Number of content slides/sections in the carousel body (default: 3, recommended: 3-7 for optimal engagement)."),
    },
    { title: "Generate Carousel", ...READ_ONLY_EXTERNAL },
    async ({ topic, sections }) => {
      const result = await client.generateCarousel(topic, sections);
      let text = `Carousel for "${topic}":\n\n`;
      text += `Intro: ${result.intro.title}\n${result.intro.description}\n\n`;
      result.sections.forEach((s, i) => { text += `Slide ${i + 2}: ${s.title}\n${s.text}\n\n`; });
      text += `CTA: ${result.outro.title}\n${result.outro.description}`;
      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.tool(
    "enhance_post",
    "Remix/rewrite a LinkedIn post to improve its quality. Applies tone, style, and formatting improvements based on the selected preset. Returns the enhanced version of the post.",
    {
      postContent: z.string().describe("The original LinkedIn post content to enhance/rewrite."),
      industry: z.string().optional().describe("Industry context for targeted optimization (e.g. 'tech', 'finance', 'marketing')."),
      tone: z.string().optional().describe("Target tone for the rewrite (e.g. 'professional', 'witty', 'inspirational', 'conversational')."),
      preset: z.string().optional().describe("Enhancement preset: 'improve' (general quality boost), 'shorten' (make more concise), 'expand' (add detail and depth), 'hook' (strengthen the opening line), 'cta' (add/improve call-to-action)."),
      useEmojis: z.boolean().optional().describe("Whether to include emojis in the enhanced post (default: false)."),
      includeHashtags: z.boolean().optional().describe("Whether to append relevant hashtags to the enhanced post (default: false)."),
    },
    { title: "Enhance Post", ...READ_ONLY_EXTERNAL },
    async (input) => {
      const result = await client.enhancePost(input);
      return { content: [{ type: "text" as const, text: `Enhanced post:\n\n${result.content}` }] };
    }
  );

  server.tool(
    "get_post_feedback",
    "Get AI-powered feedback and actionable suggestions on a LinkedIn post draft. Analyzes hook quality, readability, hashtag usage, call-to-action strength, and more. Returns prioritized suggestions for improvement.",
    {
      content: z.string().describe("The full LinkedIn post content to analyze for feedback."),
      industry: z.string().optional().describe("Industry context to tailor feedback (e.g. 'tech', 'finance', 'marketing')."),
      tone: z.string().optional().describe("Intended tone of the post, used to evaluate tone alignment (e.g. 'professional', 'conversational')."),
      hasMedia: z.boolean().optional().describe("Whether the post will include an image, video, or document attachment. Affects media-related suggestions."),
    },
    { title: "Get Post Feedback", ...READ_ONLY_IDEMPOTENT_EXTERNAL },
    async (args) => {
      const result = await client.getPostFeedback(args);
      const fb = result.suggestions.map((s) => `[${s.priority.toUpperCase()}] ${s.category}: ${s.suggestion}`).join("\n");
      return { content: [{ type: "text" as const, text: `Post Feedback (${result.suggestions.length} suggestions):\n\n${fb}` }] };
    }
  );

  // ──────────────────────────────────────────────────────────────
  //  Post Management Tools
  // ──────────────────────────────────────────────────────────────

  server.tool(
    "list_posts",
    "List your LinkedIn posts stored in Writio. Filter by status to see only drafts, scheduled, or published posts. Returns post ID, status, content preview, and creation date.",
    {
      status: z.enum(["draft", "scheduled", "published"]).optional().describe("Filter posts by status. Omit to return all posts regardless of status."),
    },
    { title: "List Posts", ...READ_ONLY },
    async ({ status }) => {
      const result = await client.listPosts(status);
      if (!result.posts.length) return { content: [{ type: "text" as const, text: `No ${status || ""} posts found.` }] };
      const list = result.posts.map((p) => {
        const preview = (p.content || "").substring(0, 100) + ((p.content || "").length > 100 ? "..." : "");
        return `[${p.status}] ${p.id}: ${preview}\nCreated: ${p.created_at || "N/A"}`;
      }).join("\n\n");
      return { content: [{ type: "text" as const, text: `Found ${result.posts.length} posts:\n\n${list}` }] };
    }
  );

  server.tool(
    "get_post",
    "Get the full details of a specific LinkedIn post by its ID, including content, status, industry, tone, media info, and timestamps.",
    {
      postId: z.string().describe("The unique post ID to retrieve. Get post IDs from list_posts or create_draft."),
    },
    { title: "Get Post", ...READ_ONLY },
    async ({ postId }) => {
      const result = await client.getPost(postId);
      const p = result.post;
      return { content: [{ type: "text" as const, text: `Post ${p.id}:\n\nStatus: ${p.status}\nIndustry: ${p.industry || "N/A"}\nTone: ${p.tone || "N/A"}\nMedia: ${p.media_type || "none"}\nCreated: ${p.created_at}\nUpdated: ${p.updated_at}\n\nContent:\n${p.content || "(empty)"}` }] };
    }
  );

  // ──────────────────────────────────────────────────────────────
  //  Scheduling & Queue Tools
  // ──────────────────────────────────────────────────────────────

  server.tool(
    "schedule_post",
    "Schedule a LinkedIn post to be published at the next available time slot in your posting schedule. Provide either new content directly or reference an existing draft by post ID.",
    {
      content: z.string().optional().describe("The LinkedIn post content to schedule. Required if postId is not provided."),
      postId: z.string().optional().describe("ID of an existing draft post to schedule. Required if content is not provided. Get IDs from list_posts or create_draft."),
      industry: z.string().optional().describe("Industry context for the post (e.g. 'tech', 'finance')."),
      tone: z.string().optional().describe("Writing tone for the post (e.g. 'professional', 'conversational')."),
      posting_as: z.enum(["personal", "organization"]).optional().describe("Who to post as: 'personal' for your LinkedIn profile, 'organization' for a company page."),
      org_id: z.string().optional().describe("LinkedIn organization ID when posting as a company page. Get IDs from list_organizations."),
    },
    { title: "Schedule Post", ...WRITE_EXTERNAL },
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

  server.tool(
    "post_now",
    "Immediately publish an existing post to LinkedIn. The post must already exist in Writio (created via create_draft or found via list_posts). This action is irreversible.",
    {
      postId: z.string().describe("The ID of the post to publish immediately to LinkedIn. The post must already exist in Writio."),
    },
    { title: "Post Now", ...WRITE_EXTERNAL },
    async ({ postId }) => {
      await client.postNow(postId);
      return { content: [{ type: "text" as const, text: `Post ${postId} has been published to LinkedIn.` }] };
    }
  );

  server.tool(
    "list_queue",
    "List your upcoming scheduled posts in the publishing queue. Shows queue entry ID, scheduled time, status, and content preview for each entry.",
    {
      status: z.string().optional().describe("Filter queue entries by status (e.g. 'pending', 'failed', 'published'). Omit to show all entries."),
      limit: z.number().optional().describe("Maximum number of queue entries to return (default: 50, max: 100)."),
    },
    { title: "List Queue", ...READ_ONLY },
    async ({ status, limit }) => {
      const result = await client.listQueueEntries(status, limit);
      if (!result.queueEntries.length) return { content: [{ type: "text" as const, text: "Your queue is empty. No scheduled posts." }] };
      const list = result.queueEntries.map((e) => {
        const preview = (e.posts?.content || "").substring(0, 100) + ((e.posts?.content || "").length > 100 ? "..." : "");
        return `[${e.status || "pending"}] ${e.scheduled_datetime}\n  ${preview}`;
      }).join("\n\n");
      return { content: [{ type: "text" as const, text: `Queue (${result.queueEntries.length} entries):\n\n${list}` }] };
    }
  );

  // No-param tools: use 4-param overload (name, description, annotations, handler)
  server.tool(
    "get_next_slot",
    "Get the next available posting time slot in your weekly schedule. Use this before schedule_post to see when your next post will go out.",
    { title: "Get Next Slot", ...READ_ONLY },
    async () => {
      const result = await client.getNextSlot();
      return { content: [{ type: "text" as const, text: `Next available slot: ${result.nextSlot.datetime}\nFuture slots available: ${result.futureCount}` }] };
    }
  );

  server.tool(
    "get_schedule",
    "Get your weekly posting schedule showing all configured time slots when posts are automatically published to LinkedIn.",
    { title: "Get Schedule", ...READ_ONLY },
    async () => {
      const result = await client.getSchedule();
      if (!result.schedule.length) return { content: [{ type: "text" as const, text: "No posting schedule configured. Set up time slots in Writio > Queue > Edit Posting Schedule." }] };
      const slots = result.schedule.map((s) => `${s.day} at ${s.time}`).join("\n");
      return { content: [{ type: "text" as const, text: `Your posting schedule (${result.schedule.length} slots):\n\n${slots}` }] };
    }
  );

  server.tool(
    "retry_failed_post",
    "Retry a failed scheduled post by claiming a new time slot and re-attempting publication to LinkedIn. Use list_queue with status 'failed' to find failed entries.",
    {
      queueEntryId: z.string().describe("The queue entry ID of the failed post to retry. Find failed entries using list_queue with status 'failed'."),
    },
    { title: "Retry Failed Post", ...WRITE_EXTERNAL },
    async ({ queueEntryId }) => {
      await client.retryFailedPost(queueEntryId);
      return { content: [{ type: "text" as const, text: `Failed post ${queueEntryId} has been requeued for retry.` }] };
    }
  );

  // ──────────────────────────────────────────────────────────────
  //  Analytics Tools
  // ──────────────────────────────────────────────────────────────

  server.tool(
    "get_dashboard",
    "Get your Writio dashboard overview including total posts count, queued posts, current subscription tier, usage stats, and LinkedIn connection status.",
    { title: "Get Dashboard", ...READ_ONLY },
    async () => {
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
    }
  );

  server.tool(
    "get_analytics",
    "Get detailed LinkedIn post analytics including impressions, likes, comments, reshares, engagement rate, and best posting times heatmap. Covers the last 30 days of activity.",
    { title: "Get Analytics", ...READ_ONLY },
    async () => {
      const result = await client.getCommunityAnalytics();
      const a = result.aggregates;
      let text = `LinkedIn Analytics (last ${result.days} days):\n\n`;
      text += `Impressions: ${a.impressions.toLocaleString()}\n`;
      text += `Likes: ${a.likes.toLocaleString()}\n`;
      text += `Comments: ${a.comments.toLocaleString()}\n`;
      text += `Reshares: ${a.reshares.toLocaleString()}\n`;
      text += `Engagement Rate: ${(a.engagementRate * 100).toFixed(2)}%\n`;
      if (result.heatmap?.bestSlots?.length) {
        const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        text += `\nBest Posting Times:\n`;
        result.heatmap.bestSlots.slice(0, 5).forEach((s) => {
          text += `  ${days[s.day]} at ${s.hour}:00 (score: ${s.score.toFixed(1)})\n`;
        });
      }
      if (result.results?.length) {
        text += `\nTop Posts:\n`;
        result.results.slice(0, 5).forEach((p, i) => {
          text += `${i + 1}. ${p.contentPreview.substring(0, 80)}...\n   Views: ${p.impressions} | Likes: ${p.likes} | Comments: ${p.comments}\n`;
        });
      }
      return { content: [{ type: "text" as const, text }] };
    }
  );

  server.tool(
    "get_followers",
    "Get your current LinkedIn follower count and the timestamp of the last update.",
    { title: "Get Followers", ...READ_ONLY },
    async () => {
      const result = await client.getFollowerCount();
      return { content: [{ type: "text" as const, text: `LinkedIn followers: ${result.count.toLocaleString()}\nLast updated: ${result.timestamp}` }] };
    }
  );

  server.tool(
    "get_usage",
    "Get your current Writio account usage statistics and tier limits, including posts remaining, drafts used, remixes available, and feature access.",
    { title: "Get Usage", ...READ_ONLY },
    async () => {
      const result = await client.getUsage();
      let text = `Account Tier: ${result.tier}\n\nUsage:\n`;
      for (const [key, value] of Object.entries(result.usage)) {
        text += `  ${key}: ${value}\n`;
      }
      text += `\nLimits:\n`;
      for (const [key, value] of Object.entries(result.limits)) {
        text += `  ${key}: ${value}\n`;
      }
      return { content: [{ type: "text" as const, text }] };
    }
  );

  // ──────────────────────────────────────────────────────────────
  //  Inspirations Tools
  // ──────────────────────────────────────────────────────────────

  server.tool(
    "get_inspirations",
    "Get curated content inspirations — AI-generated LinkedIn post ideas based on trending news and topics tailored to your interests. Each inspiration includes a title, summary, and suggested angle.",
    { title: "Get Inspirations", ...READ_ONLY_EXTERNAL },
    async () => {
      const result = await client.getInspirations();
      if (!result.inspirations.length) return { content: [{ type: "text" as const, text: "No inspirations available right now. Check back later or refresh in the Writio app." }] };
      const list = result.inspirations.map((ins) => `- ${ins.title}\n  ${ins.summary}\n  Angle: ${ins.angle}\n  ID: ${ins.id}`).join("\n\n");
      return { content: [{ type: "text" as const, text: `Inspirations (${result.inspirations.length}):\n\n${list}\n\nUse 'use_inspiration_as_draft' with an inspiration ID to turn one into a draft post.` }] };
    }
  );

  server.tool(
    "use_inspiration_as_draft",
    "Convert a content inspiration into a LinkedIn post draft that you can edit and schedule. Get inspiration IDs from the get_inspirations tool.",
    {
      inspirationId: z.string().describe("The unique inspiration ID to convert into a draft post. Get IDs from the get_inspirations tool."),
    },
    { title: "Use Inspiration as Draft", ...WRITE_EXTERNAL },
    async ({ inspirationId }) => {
      const result = await client.useInspirationAsDraft(inspirationId);
      return { content: [{ type: "text" as const, text: `Inspiration converted to draft.\n\nDraft ID: ${result.draftId}\n\nYou can now view it with get_post, edit the content, or schedule it with schedule_post.` }] };
    }
  );

  // ──────────────────────────────────────────────────────────────
  //  Organization / Company Page Tools
  // ──────────────────────────────────────────────────────────────

  server.tool(
    "list_organizations",
    "List LinkedIn organizations (company pages) you have admin access to and can post as. Returns org IDs needed for the posting_as parameter in create_draft and schedule_post.",
    {
      refresh: z.boolean().optional().describe("Set to true to force a fresh fetch from LinkedIn API instead of using the cached organization list."),
    },
    { title: "List Organizations", ...READ_ONLY },
    async ({ refresh }) => {
      const result = await client.getLinkedInOrgs(refresh);
      if (!result.organizations.length) return { content: [{ type: "text" as const, text: "No LinkedIn organizations found. You need to be an administrator of a LinkedIn company page to post as an organization." }] };
      const list = result.organizations.map((org) => `- ${org.orgName} (ID: ${org.orgId})${org.orgVanityName ? `\n  URL: linkedin.com/company/${org.orgVanityName}` : ""}`).join("\n\n");
      return { content: [{ type: "text" as const, text: `Your LinkedIn organizations (${result.organizations.length})${result.cached ? " [cached]" : ""}:\n\n${list}\n\nUse an org ID with create_draft or schedule_post (posting_as: 'organization') to post as that company page.` }] };
    }
  );

  server.tool(
    "get_org_analytics",
    "Get detailed analytics for a LinkedIn company page including share statistics (impressions, clicks, likes, comments), follower counts (organic vs paid), and top-performing posts.",
    {
      orgId: z.string().describe("LinkedIn organization ID to get analytics for. Get available org IDs from list_organizations."),
      days: z.number().optional().describe("Number of days to look back for analytics data (default: 30, max: 365)."),
    },
    { title: "Get Org Analytics", ...READ_ONLY },
    async ({ orgId, days }) => {
      const result = await client.getOrgAnalytics(orgId, days);
      let text = `Organization Analytics (${result.orgId}, last ${result.days} days):\n\n`;
      if (result.shareStats) {
        const s = result.shareStats;
        text += `Share Statistics:\n  Impressions: ${s.uniqueImpressionsCount.toLocaleString()}\n  Clicks: ${s.clickCount.toLocaleString()}\n  Likes: ${s.likeCount.toLocaleString()}\n  Comments: ${s.commentCount.toLocaleString()}\n  Engagement: ${(s.engagement * 100).toFixed(2)}%\n\n`;
      }
      if (result.followerStats) {
        const f = result.followerStats;
        text += `Follower Statistics:\n  Total: ${f.totalFollowerCount.toLocaleString()}\n  Organic: ${f.organicFollowerCount.toLocaleString()}\n  Paid: ${f.paidFollowerCount.toLocaleString()}\n\n`;
      }
      if (result.topPosts?.length) {
        text += `Top Posts:\n`;
        result.topPosts.slice(0, 5).forEach((p, i) => {
          text += `${i + 1}. ${p.contentPreview.substring(0, 80)}...\n   Views: ${p.impressions} | Likes: ${p.likes} | Comments: ${p.comments} | Clicks: ${p.clicks}\n`;
        });
      }
      return { content: [{ type: "text" as const, text }] };
    }
  );
}

function registerPrompts(server: McpServer) {
  server.prompt(
    "create-linkedin-post",
    "Step-by-step guide to create an optimized LinkedIn post with Writio. Walks through topic selection, hook generation, drafting, feedback, and scheduling.",
    {
      topic: z.string().describe("The topic or subject for the LinkedIn post"),
      tone: z.string().optional().describe("Desired writing tone (e.g. professional, conversational, witty)"),
      industry: z.string().optional().describe("Industry context (e.g. tech, finance, marketing)"),
    },
    async ({ topic, tone, industry }) => ({
      messages: [{
        role: "user" as const,
        content: {
          type: "text" as const,
          text: `Help me create a LinkedIn post about: ${topic}${tone ? `\nTone: ${tone}` : ""}${industry ? `\nIndustry: ${industry}` : ""}\n\nPlease follow these steps using the Writio tools:\n1. Use generate_hooks to create 5 hook options for this topic\n2. Let me pick my favorite hook, then draft the full post\n3. Use create_draft to save it to Writio\n4. Use get_post_feedback to get AI suggestions on the draft\n5. Use enhance_post if improvements are needed\n6. Use generate_hashtags for relevant hashtags\n7. When ready, use schedule_post or post_now to publish`,
        },
      }],
    })
  );

  server.prompt(
    "weekly-content-plan",
    "Generate a weekly LinkedIn content plan with post ideas for each day based on your industry and content goals.",
    {
      industry: z.string().describe("Your industry (e.g. tech, finance, marketing)"),
      posts_per_week: z.string().optional().describe("Number of posts per week (default: 4)"),
      goals: z.string().optional().describe("Content goals (e.g. thought leadership, lead generation, brand awareness)"),
    },
    async ({ industry, posts_per_week, goals }) => ({
      messages: [{
        role: "user" as const,
        content: {
          type: "text" as const,
          text: `Create a weekly LinkedIn content plan for me.\n\nIndustry: ${industry}\nPosts per week: ${posts_per_week || "4"}\nGoals: ${goals || "Build thought leadership and engagement"}\n\nFor each post day, please:\n1. Suggest a topic and content angle\n2. Use generate_hooks to create hook options\n3. Draft the post content\n4. Use create_draft to save each post to Writio\n5. Use schedule_post to schedule them across the week\n\nAlso check my current schedule with get_schedule to know the available time slots.`,
        },
      }],
    })
  );

  server.prompt(
    "analyze-performance",
    "Analyze your LinkedIn posting performance and get recommendations for improvement based on analytics data.",
    {
      timeframe: z.string().optional().describe("Analysis timeframe (e.g. 'last week', 'last month')"),
    },
    async ({ timeframe }) => ({
      messages: [{
        role: "user" as const,
        content: {
          type: "text" as const,
          text: `Analyze my LinkedIn posting performance${timeframe ? ` for ${timeframe}` : ""}.\n\nPlease use these Writio tools:\n1. get_analytics — to see impressions, engagement, and best posting times\n2. get_followers — to check current follower count\n3. list_posts with status 'published' — to see recent published posts\n4. get_dashboard — for overall account health\n\nThen provide:\n- Summary of key metrics\n- Top performing posts and what made them work\n- Best posting times from the heatmap\n- Actionable recommendations to improve engagement\n- Suggested topics based on what performed well`,
        },
      }],
    })
  );
}

function registerResources(server: McpServer, client: WritioAPIClient) {
  server.resource(
    "posting-schedule",
    "writio://schedule",
    {
      description: "Your current weekly LinkedIn posting schedule showing all configured time slots.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(await client.getSchedule(), null, 2),
      }],
    })
  );

  server.resource(
    "account-usage",
    "writio://usage",
    {
      description: "Your current Writio account tier, usage statistics, and plan limits.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(await client.getUsage(), null, 2),
      }],
    })
  );

  server.resource(
    "analytics-summary",
    "writio://analytics",
    {
      description: "LinkedIn analytics summary including impressions, engagement, and best posting times for the last 30 days.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(await client.getCommunityAnalytics(), null, 2),
      }],
    })
  );

  server.resource(
    "content-inspirations",
    "writio://inspirations",
    {
      description: "Curated LinkedIn post ideas and content inspirations based on trending news and your interests.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(await client.getInspirations(), null, 2),
      }],
    })
  );
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // CORS
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, mcp-session-id");
  res.setHeader("Access-Control-Expose-Headers", "mcp-session-id");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  const authHeader = req.headers["authorization"] || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();

  if (!token) {
    return res.status(401).json({
      error: "Missing Authorization header. Provide a Bearer token from Writio > Settings > API Access.",
    });
  }

  try {
    const client = new WritioAPIClient(API_URL, token);
    const server = new McpServer({
      name: "Writio",
      version: "0.1.3",
    });

    registerTools(server, client);
    registerPrompts(server);
    registerResources(server, client);

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message || "Internal server error" });
    }
  }
}
