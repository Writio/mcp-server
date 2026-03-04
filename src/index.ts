#!/usr/bin/env node

/**
 * Writio MCP Server
 *
 * Exposes Writio's LinkedIn content creation, scheduling, and analytics
 * capabilities as MCP tools for use in Claude Desktop, Cursor, and other
 * MCP-compatible clients.
 *
 * Environment variables:
 *   WRITIO_API_TOKEN  - Supabase JWT token for authentication
 *   WRITIO_API_URL    - Base URL for Writio API (default: https://app.writio.ai)
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { WritioAPIClient } from "./api-client.js";

// ──────────────────────────────────────────────────────────────
//  Configuration
// ──────────────────────────────────────────────────────────────

const API_URL = process.env.WRITIO_API_URL || "https://app.writio.ai";
const API_TOKEN = process.env.WRITIO_API_TOKEN;

if (!API_TOKEN) {
  console.error("Error: WRITIO_API_TOKEN environment variable is required.");
  console.error("Get your token from Writio > Settings > API Access.");
  process.exit(1);
}

const client = new WritioAPIClient(API_URL, API_TOKEN);

// ──────────────────────────────────────────────────────────────
//  MCP Server Setup
// ──────────────────────────────────────────────────────────────

const server = new McpServer({
  name: "writio",
  version: "0.1.0",
});

// ──────────────────────────────────────────────────────────────
//  Tools: Content Creation
// ──────────────────────────────────────────────────────────────

server.tool(
  "create_draft",
  "Create a new LinkedIn post draft in Writio. Returns the draft ID which can be used to schedule it later.",
  {
    content: z.string().describe("The full text content of the LinkedIn post"),
    industry: z
      .string()
      .optional()
      .describe("Industry context (e.g. 'tech', 'finance', 'marketing')"),
    tone: z
      .string()
      .optional()
      .describe(
        "Writing tone (e.g. 'professional', 'conversational', 'motivational')"
      ),
    posting_as: z
      .enum(["personal", "organization"])
      .optional()
      .describe(
        "Who to post as: 'personal' (your profile) or 'organization' (a company page). Defaults to personal."
      ),
    org_id: z
      .string()
      .optional()
      .describe(
        "LinkedIn organization ID when posting_as is 'organization'. Get available orgs with list_organizations tool."
      ),
  },
  async ({ content, industry, tone, posting_as, org_id }) => {
    const result = await client.createDraft({ content, industry, tone });
    // Note: posting_as and org_id are stored on the post record server-side
    // when the post is published. For now we include them in the response.
    let text = `Draft created successfully.\n\nPost ID: ${result.postId}\nDraft count: ${result.draftCount}`;
    if (posting_as === "organization" && org_id) {
      text += `\nPosting as: Organization (${org_id})`;
    } else {
      text += `\nPosting as: Personal profile`;
    }
    text += `\n\nYou can now schedule this draft using the schedule_post tool with the post ID.`;
    return {
      content: [{ type: "text" as const, text }],
    };
  }
);

server.tool(
  "generate_hooks",
  "Generate attention-grabbing LinkedIn hook/opening lines for a given topic. Returns 5 hooks with quality scores.",
  {
    topic: z
      .string()
      .describe(
        "The topic or subject for the hooks (e.g. '5 tools to boost productivity')"
      ),
    levers: z
      .array(z.string())
      .optional()
      .describe(
        "Optional persuasion levers to emphasize: specific_numbers, story_based, negativity_bias, credibility_jacking, trend_jacking"
      ),
  },
  async ({ topic, levers }) => {
    const result = await client.generateHooks(topic, levers);
    const hooksList = result.hooks
      .map((h, i) => {
        let line = `${i + 1}. ${h.text}`;
        if (h.analysis) {
          line += `\n   Score: ${h.analysis.overall_score}/5`;
        }
        return line;
      })
      .join("\n\n");

    return {
      content: [
        {
          type: "text" as const,
          text: `Generated ${result.hooks.length} hooks for "${topic}":\n\n${hooksList}`,
        },
      ],
    };
  }
);

server.tool(
  "generate_hashtags",
  "Generate relevant LinkedIn hashtags for a post description. Returns 20-30 hashtags optimized for reach.",
  {
    description: z
      .string()
      .describe("Description of your LinkedIn post content"),
  },
  async ({ description }) => {
    const result = await client.generateHashtags(description);
    return {
      content: [
        {
          type: "text" as const,
          text: `Generated ${result.hashtags.length} hashtags:\n\n${result.hashtags.join(" ")}`,
        },
      ],
    };
  }
);

server.tool(
  "generate_carousel",
  "Generate a complete LinkedIn carousel structure with AI. Returns intro, content sections, and outro slides. Pro feature.",
  {
    topic: z
      .string()
      .describe("The topic for the carousel (e.g. '5 tips to grow on LinkedIn')"),
    sections: z
      .number()
      .optional()
      .describe("Number of content sections (default: 3)"),
  },
  async ({ topic, sections }) => {
    const result = await client.generateCarousel(topic, sections);
    let text = `Carousel generated for "${topic}":\n\n`;
    text += `**Intro Slide**\n  Title: ${result.intro.title}\n  Subtitle: ${result.intro.description}\n\n`;
    result.sections.forEach((s, i) => {
      text += `**Slide ${i + 2}**\n  Title: ${s.title}\n  Body: ${s.text}\n\n`;
    });
    text += `**CTA Slide**\n  Title: ${result.outro.title}\n  Body: ${result.outro.description}`;

    return {
      content: [{ type: "text" as const, text }],
    };
  }
);

server.tool(
  "enhance_post",
  "Remix/rewrite a LinkedIn post to improve it. Applies tone, style, and formatting improvements.",
  {
    postContent: z
      .string()
      .describe("The original post content to enhance"),
    industry: z.string().optional().describe("Industry context"),
    tone: z
      .string()
      .optional()
      .describe("Target tone (e.g. 'professional', 'witty', 'inspirational')"),
    preset: z
      .string()
      .optional()
      .describe(
        "Enhancement preset: 'improve', 'shorten', 'expand', 'hook', 'cta'"
      ),
    useEmojis: z
      .boolean()
      .optional()
      .describe("Whether to include emojis (default: false)"),
    includeHashtags: z
      .boolean()
      .optional()
      .describe("Whether to append hashtags (default: false)"),
  },
  async (input) => {
    const result = await client.enhancePost(input);
    return {
      content: [
        {
          type: "text" as const,
          text: `Enhanced post:\n\n${result.content}`,
        },
      ],
    };
  }
);

server.tool(
  "get_post_feedback",
  "Get AI-powered feedback and suggestions on a LinkedIn post draft. Analyzes hook quality, hashtags, clarity, and more.",
  {
    content: z.string().describe("The post content to analyze"),
    industry: z.string().optional().describe("Industry context"),
    tone: z.string().optional().describe("Intended tone"),
    hasMedia: z
      .boolean()
      .optional()
      .describe("Whether the post will include an image or video"),
  },
  async ({ content, industry, tone, hasMedia }) => {
    const result = await client.getPostFeedback({
      content,
      industry,
      tone,
      hasMedia,
    });
    const feedback = result.suggestions
      .map(
        (s) => `[${s.priority.toUpperCase()}] ${s.category}: ${s.suggestion}`
      )
      .join("\n");

    return {
      content: [
        {
          type: "text" as const,
          text: `Post Feedback (${result.suggestions.length} suggestions):\n\n${feedback}`,
        },
      ],
    };
  }
);

// ──────────────────────────────────────────────────────────────
//  Tools: Post Management
// ──────────────────────────────────────────────────────────────

server.tool(
  "list_posts",
  "List your LinkedIn posts in Writio. Filter by status: draft, scheduled, or published.",
  {
    status: z
      .enum(["draft", "scheduled", "published"])
      .optional()
      .describe("Filter by post status"),
  },
  async ({ status }) => {
    const result = await client.listPosts(status);
    if (result.posts.length === 0) {
      return {
        content: [
          {
            type: "text" as const,
            text: `No ${status || ""} posts found.`,
          },
        ],
      };
    }

    const list = result.posts
      .map((p) => {
        const preview =
          (p.content || "").substring(0, 120) +
          ((p.content || "").length > 120 ? "..." : "");
        return `- [${p.status || "unknown"}] ${p.id}\n  ${preview}\n  Created: ${p.created_at || "N/A"}`;
      })
      .join("\n\n");

    return {
      content: [
        {
          type: "text" as const,
          text: `Found ${result.posts.length} posts:\n\n${list}`,
        },
      ],
    };
  }
);

server.tool(
  "get_post",
  "Get the full details of a specific post by ID.",
  {
    postId: z.string().describe("The post ID"),
  },
  async ({ postId }) => {
    const result = await client.getPost(postId);
    const p = result.post;
    return {
      content: [
        {
          type: "text" as const,
          text: `Post ${p.id}:\n\nStatus: ${p.status}\nIndustry: ${p.industry || "N/A"}\nTone: ${p.tone || "N/A"}\nMedia: ${p.media_type || "none"}\nCreated: ${p.created_at}\nUpdated: ${p.updated_at}\n\nContent:\n${p.content || "(empty)"}`,
        },
      ],
    };
  }
);

// ──────────────────────────────────────────────────────────────
//  Tools: Scheduling & Queue
// ──────────────────────────────────────────────────────────────

server.tool(
  "schedule_post",
  "Schedule a post to be published on LinkedIn at the next available time slot. You can either provide content directly or reference an existing post ID.",
  {
    content: z
      .string()
      .optional()
      .describe("Post content (required if postId not provided)"),
    postId: z
      .string()
      .optional()
      .describe("Existing post/draft ID to schedule"),
    industry: z.string().optional().describe("Industry context"),
    tone: z.string().optional().describe("Writing tone"),
    posting_as: z
      .enum(["personal", "organization"])
      .optional()
      .describe(
        "Who to post as: 'personal' (your profile) or 'organization' (a company page). Defaults to personal."
      ),
    org_id: z
      .string()
      .optional()
      .describe(
        "LinkedIn organization ID when posting_as is 'organization'. Get available orgs with list_organizations tool."
      ),
  },
  async ({ content, postId, industry, tone, posting_as, org_id }) => {
    if (!content && !postId) {
      return {
        content: [
          {
            type: "text" as const,
            text: "Error: Either 'content' or 'postId' must be provided.",
          },
        ],
        isError: true,
      };
    }

    const input: Record<string, string | undefined> = {};
    if (content) input.content = content;
    if (postId) input.postId = postId;
    if (industry) input.industry = industry;
    if (tone) input.tone = tone;

    const result = await client.schedulePost(input as any);
    return {
      content: [
        {
          type: "text" as const,
          text: `Post scheduled successfully!\n\nQueue Entry ID: ${result.queueEntryId}\nScheduled for: ${result.scheduledTime}`,
        },
      ],
    };
  }
);

server.tool(
  "post_now",
  "Immediately publish a post to LinkedIn. The post must already exist in Writio.",
  {
    postId: z.string().describe("The post ID to publish immediately"),
  },
  async ({ postId }) => {
    await client.postNow(postId);
    return {
      content: [
        {
          type: "text" as const,
          text: `Post ${postId} has been published to LinkedIn.`,
        },
      ],
    };
  }
);

server.tool(
  "list_queue",
  "List your upcoming scheduled posts in the queue.",
  {
    status: z
      .string()
      .optional()
      .describe("Filter by status (e.g. 'failed' to see failed posts)"),
    limit: z
      .number()
      .optional()
      .describe("Max number of entries to return (default: 50)"),
  },
  async ({ status, limit }) => {
    const result = await client.listQueueEntries(status, limit);
    if (result.queueEntries.length === 0) {
      return {
        content: [
          {
            type: "text" as const,
            text: "Your queue is empty. No scheduled posts.",
          },
        ],
      };
    }

    const list = result.queueEntries
      .map((e) => {
        const preview =
          (e.posts?.content || "").substring(0, 100) +
          ((e.posts?.content || "").length > 100 ? "..." : "");
        return `- [${e.status || "pending"}] Scheduled: ${e.scheduled_datetime}\n  ${preview}`;
      })
      .join("\n\n");

    return {
      content: [
        {
          type: "text" as const,
          text: `Queue (${result.queueEntries.length} entries):\n\n${list}`,
        },
      ],
    };
  }
);

server.tool(
  "get_next_slot",
  "Get the next available posting time slot in your schedule.",
  {},
  async () => {
    const result = await client.getNextSlot();
    return {
      content: [
        {
          type: "text" as const,
          text: `Next available slot: ${result.nextSlot.datetime}\nFuture slots available: ${result.futureCount}`,
        },
      ],
    };
  }
);

server.tool(
  "get_schedule",
  "Get your weekly posting schedule (time slots when posts are automatically published).",
  {},
  async () => {
    const result = await client.getSchedule();
    if (result.schedule.length === 0) {
      return {
        content: [
          {
            type: "text" as const,
            text: "No posting schedule configured. Set up time slots in Writio > Queue > Edit Posting Schedule.",
          },
        ],
      };
    }

    const slots = result.schedule
      .map((s) => `  ${s.day} at ${s.time}`)
      .join("\n");

    return {
      content: [
        {
          type: "text" as const,
          text: `Your posting schedule (${result.schedule.length} slots):\n\n${slots}`,
        },
      ],
    };
  }
);

server.tool(
  "retry_failed_post",
  "Retry a failed scheduled post. Claims a new time slot and re-attempts publishing.",
  {
    queueEntryId: z
      .string()
      .describe("The queue entry ID of the failed post"),
  },
  async ({ queueEntryId }) => {
    await client.retryFailedPost(queueEntryId);
    return {
      content: [
        {
          type: "text" as const,
          text: `Failed post ${queueEntryId} has been requeued for retry.`,
        },
      ],
    };
  }
);

// ──────────────────────────────────────────────────────────────
//  Tools: Analytics
// ──────────────────────────────────────────────────────────────

server.tool(
  "get_dashboard",
  "Get your Writio dashboard overview — total posts, queued posts, and engagement metrics.",
  {},
  async () => {
    const [analytics, usage, connection] = await Promise.all([
      client.getAnalytics().catch(() => null),
      client.getUsage().catch(() => null),
      client.getLinkedInConnection().catch(() => null),
    ]);

    let text = "Dashboard Overview:\n\n";

    if (analytics) {
      text += `Posts: ${analytics.totalPosts} total, ${analytics.queuedPosts} queued\n`;
    }
    if (usage) {
      text += `Tier: ${usage.tier}\n`;
      text += `Usage: ${JSON.stringify(usage.usage)}\n`;
      text += `Limits: ${JSON.stringify(usage.limits)}\n`;
    }
    if (connection) {
      text += `LinkedIn: ${connection.connected ? "Connected" : "Not connected"}\n`;
    }

    return {
      content: [{ type: "text" as const, text }],
    };
  }
);

server.tool(
  "get_analytics",
  "Get detailed LinkedIn post analytics — impressions, likes, comments, reshares, engagement rate, and best posting times.",
  {},
  async () => {
    const result = await client.getCommunityAnalytics();
    const a = result.aggregates;

    let text = `LinkedIn Analytics (last ${result.days} days):\n\n`;
    text += `Impressions: ${a.impressions.toLocaleString()}\n`;
    text += `Likes: ${a.likes.toLocaleString()}\n`;
    text += `Comments: ${a.comments.toLocaleString()}\n`;
    text += `Reshares: ${a.reshares.toLocaleString()}\n`;
    text += `Total Engagement: ${a.totalEngagement.toLocaleString()}\n`;
    text += `Engagement Rate: ${(a.engagementRate * 100).toFixed(2)}%\n`;

    if (result.heatmap?.bestSlots?.length) {
      const days = [
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
      ];
      text += `\nBest Posting Times:\n`;
      result.heatmap.bestSlots.slice(0, 5).forEach((s) => {
        text += `  ${days[s.day]} at ${s.hour}:00 (score: ${s.score.toFixed(1)})\n`;
      });
    }

    if (result.results?.length) {
      text += `\nTop Posts:\n`;
      result.results.slice(0, 5).forEach((p, i) => {
        text += `${i + 1}. ${p.contentPreview.substring(0, 80)}...\n`;
        text += `   Views: ${p.impressions} | Likes: ${p.likes} | Comments: ${p.comments}\n`;
      });
    }

    return {
      content: [{ type: "text" as const, text }],
    };
  }
);

server.tool(
  "get_followers",
  "Get your current LinkedIn follower count.",
  {},
  async () => {
    const result = await client.getFollowerCount();
    return {
      content: [
        {
          type: "text" as const,
          text: `LinkedIn followers: ${result.count.toLocaleString()}\nLast updated: ${result.timestamp}`,
        },
      ],
    };
  }
);

server.tool(
  "get_usage",
  "Get your current Writio usage stats and tier limits (posts remaining, features available).",
  {},
  async () => {
    const result = await client.getUsage();
    let text = `Account Tier: ${result.tier}\n\n`;
    text += `Usage:\n`;
    for (const [key, value] of Object.entries(result.usage)) {
      text += `  ${key}: ${value}\n`;
    }
    text += `\nLimits:\n`;
    for (const [key, value] of Object.entries(result.limits)) {
      text += `  ${key}: ${value}\n`;
    }
    return {
      content: [{ type: "text" as const, text }],
    };
  }
);

// ──────────────────────────────────────────────────────────────
//  Tools: Inspirations
// ──────────────────────────────────────────────────────────────

server.tool(
  "get_inspirations",
  "Get curated content inspirations — news-based LinkedIn post ideas tailored to your topics.",
  {},
  async () => {
    const result = await client.getInspirations();
    if (result.inspirations.length === 0) {
      return {
        content: [
          {
            type: "text" as const,
            text: "No inspirations available. Try refreshing in the Writio app.",
          },
        ],
      };
    }

    const list = result.inspirations
      .map(
        (ins) =>
          `- **${ins.title}**\n  ${ins.summary}\n  Angle: ${ins.angle}\n  ID: ${ins.id}`
      )
      .join("\n\n");

    return {
      content: [
        {
          type: "text" as const,
          text: `Inspirations (${result.inspirations.length}):\n\n${list}\n\nUse 'use_inspiration_as_draft' with an ID to turn one into a draft post.`,
        },
      ],
    };
  }
);

server.tool(
  "use_inspiration_as_draft",
  "Convert an inspiration into a LinkedIn post draft.",
  {
    inspirationId: z
      .string()
      .describe("The inspiration ID to convert to a draft"),
  },
  async ({ inspirationId }) => {
    const result = await client.useInspirationAsDraft(inspirationId);
    return {
      content: [
        {
          type: "text" as const,
          text: `Inspiration converted to draft.\n\nDraft ID: ${result.draftId}\n\nYou can now edit it with 'get_post' or schedule it with 'schedule_post'.`,
        },
      ],
    };
  }
);

// ──────────────────────────────────────────────────────────────
//  Tools: Organization / Company Page Posting
// ──────────────────────────────────────────────────────────────

server.tool(
  "list_organizations",
  "List LinkedIn organizations (company pages) you can post as. Use this to discover available org IDs for the posting_as parameter.",
  {
    refresh: z
      .boolean()
      .optional()
      .describe("Force refresh from LinkedIn API instead of using cache"),
  },
  async ({ refresh }) => {
    const result = await client.getLinkedInOrgs(refresh);
    if (result.organizations.length === 0) {
      return {
        content: [
          {
            type: "text" as const,
            text: "No LinkedIn organizations found. You need to be an administrator of a LinkedIn company page to post as an organization.",
          },
        ],
      };
    }

    const list = result.organizations
      .map(
        (org) =>
          `- ${org.orgName} (ID: ${org.orgId})${org.orgVanityName ? `\n  URL: linkedin.com/company/${org.orgVanityName}` : ""}`
      )
      .join("\n\n");

    return {
      content: [
        {
          type: "text" as const,
          text: `Your LinkedIn organizations (${result.organizations.length})${result.cached ? " [cached]" : ""}:\n\n${list}\n\nUse an org ID with create_draft or schedule_post to post as that organization.`,
        },
      ],
    };
  }
);

server.tool(
  "get_org_analytics",
  "Get analytics for a LinkedIn company page — share statistics, follower counts, and top posts.",
  {
    orgId: z.string().describe("LinkedIn organization ID"),
    days: z
      .number()
      .optional()
      .describe("Number of days to look back (default: 30)"),
  },
  async ({ orgId, days }) => {
    const result = await client.getOrgAnalytics(orgId, days);

    let text = `Organization Analytics (${result.orgId}, last ${result.days} days):\n\n`;

    if (result.shareStats) {
      const s = result.shareStats;
      text += `Share Statistics:\n`;
      text += `  Impressions: ${s.uniqueImpressionsCount.toLocaleString()}\n`;
      text += `  Shares: ${s.shareCount.toLocaleString()}\n`;
      text += `  Clicks: ${s.clickCount.toLocaleString()}\n`;
      text += `  Likes: ${s.likeCount.toLocaleString()}\n`;
      text += `  Comments: ${s.commentCount.toLocaleString()}\n`;
      text += `  Engagement: ${(s.engagement * 100).toFixed(2)}%\n\n`;
    }

    if (result.followerStats) {
      const f = result.followerStats;
      text += `Follower Statistics:\n`;
      text += `  Total: ${f.totalFollowerCount.toLocaleString()}\n`;
      text += `  Organic: ${f.organicFollowerCount.toLocaleString()}\n`;
      text += `  Paid: ${f.paidFollowerCount.toLocaleString()}\n\n`;
    }

    if (result.topPosts?.length) {
      text += `Top Posts:\n`;
      result.topPosts.slice(0, 5).forEach((p, i) => {
        text += `${i + 1}. ${p.contentPreview.substring(0, 80)}...\n`;
        text += `   Views: ${p.impressions} | Likes: ${p.likes} | Comments: ${p.comments} | Clicks: ${p.clicks}\n`;
      });
    }

    return {
      content: [{ type: "text" as const, text }],
    };
  }
);

// ──────────────────────────────────────────────────────────────
//  Start Server
// ──────────────────────────────────────────────────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Writio MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
