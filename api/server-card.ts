import type { VercelRequest, VercelResponse } from "@vercel/node";

export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", "application/json");

  res.json({
    serverInfo: {
      name: "Writio",
      displayName: "Writio — LinkedIn AI Writer & Scheduler",
      version: "0.1.3",
      homepage: "https://writio.ai",
      icon: "https://app.writio.ai/writio-icon.svg",
      description: "LinkedIn-native AI content creation, scheduling & analytics. Write and post on LinkedIn, create drafts, generate hooks & hashtags, schedule posts, and track engagement — all through natural language via MCP.",
    },
    authentication: {
      required: true,
      schemes: ["bearer"],
      instructions: "Get your API token from Writio > Settings > API Access (https://app.writio.ai/settings). Pass it as a Bearer token in the Authorization header.",
    },
    configSchema: {
      type: "object",
      required: ["writioApiToken"],
      properties: {
        writioApiToken: {
          type: "string",
          title: "Writio API Token",
          description: "Your Writio API token for authentication. Get it from https://app.writio.ai/settings under 'API Access'.",
          format: "password",
        },
        writioApiUrl: {
          type: "string",
          title: "Writio API URL",
          description: "Base URL for the Writio API. Only change this if you're self-hosting or using a development server.",
          default: "https://app.writio.ai",
        },
      },
    },
    tools: [
      {
        name: "create_draft",
        description: "Create a new LinkedIn post draft in Writio. Returns the draft ID which can be used to schedule it later with schedule_post.",
        annotations: { title: "Create Draft", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        inputSchema: {
          type: "object",
          properties: {
            content: { type: "string", description: "The full text content of the LinkedIn post. Supports line breaks, emojis, and hashtags." },
            industry: { type: "string", description: "Industry context for AI optimization (e.g. 'tech', 'finance', 'marketing', 'healthcare', 'education')." },
            tone: { type: "string", description: "Writing tone for AI suggestions (e.g. 'professional', 'conversational', 'motivational', 'witty')." },
            posting_as: { type: "string", enum: ["personal", "organization"], description: "Who to post as: 'personal' for your profile, 'organization' for a company page." },
            org_id: { type: "string", description: "LinkedIn organization ID when posting_as is 'organization'. Get IDs from list_organizations." },
          },
          required: ["content"],
        },
      },
      {
        name: "generate_hooks",
        description: "Generate 5 attention-grabbing LinkedIn hook/opening lines for a given topic. Each hook is scored on persuasion quality (1-5).",
        annotations: { title: "Generate Hooks", readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        inputSchema: {
          type: "object",
          properties: {
            topic: { type: "string", description: "The topic or subject for hook generation (e.g. '5 tools to boost productivity')." },
            levers: { type: "array", items: { type: "string" }, description: "Persuasion levers to emphasize: 'specific_numbers', 'story_based', 'negativity_bias', 'credibility_jacking', 'trend_jacking'." },
          },
          required: ["topic"],
        },
      },
      {
        name: "generate_hashtags",
        description: "Generate 20-30 relevant LinkedIn hashtags optimized for reach and discoverability based on your post content description.",
        annotations: { title: "Generate Hashtags", readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        inputSchema: {
          type: "object",
          properties: {
            description: { type: "string", description: "A brief description of your LinkedIn post content for hashtag generation." },
          },
          required: ["description"],
        },
      },
      {
        name: "generate_carousel",
        description: "Generate a complete LinkedIn carousel structure with AI. Returns intro, content sections, and CTA slides. Pro feature.",
        annotations: { title: "Generate Carousel", readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        inputSchema: {
          type: "object",
          properties: {
            topic: { type: "string", description: "The topic for the carousel (e.g. '5 tips to grow on LinkedIn')." },
            sections: { type: "number", description: "Number of content slides (default: 3, recommended: 3-7)." },
          },
          required: ["topic"],
        },
      },
      {
        name: "enhance_post",
        description: "Remix/rewrite a LinkedIn post to improve its quality. Applies tone, style, and formatting improvements based on the selected preset.",
        annotations: { title: "Enhance Post", readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        inputSchema: {
          type: "object",
          properties: {
            postContent: { type: "string", description: "The original LinkedIn post content to enhance/rewrite." },
            industry: { type: "string", description: "Industry context for targeted optimization." },
            tone: { type: "string", description: "Target tone for the rewrite (e.g. 'professional', 'witty', 'inspirational')." },
            preset: { type: "string", description: "Enhancement preset: 'improve', 'shorten', 'expand', 'hook', 'cta'." },
            useEmojis: { type: "boolean", description: "Whether to include emojis (default: false)." },
            includeHashtags: { type: "boolean", description: "Whether to append hashtags (default: false)." },
          },
          required: ["postContent"],
        },
      },
      {
        name: "get_post_feedback",
        description: "Get AI-powered feedback and actionable suggestions on a LinkedIn post draft. Analyzes hook quality, readability, hashtags, CTA, and more.",
        annotations: { title: "Get Post Feedback", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
        inputSchema: {
          type: "object",
          properties: {
            content: { type: "string", description: "The full LinkedIn post content to analyze." },
            industry: { type: "string", description: "Industry context to tailor feedback." },
            tone: { type: "string", description: "Intended tone of the post." },
            hasMedia: { type: "boolean", description: "Whether the post includes an image, video, or document." },
          },
          required: ["content"],
        },
      },
      {
        name: "list_posts",
        description: "List your LinkedIn posts in Writio. Filter by status to see drafts, scheduled, or published posts.",
        annotations: { title: "List Posts", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["draft", "scheduled", "published"], description: "Filter posts by status. Omit for all posts." },
          },
        },
      },
      {
        name: "get_post",
        description: "Get the full details of a specific post by ID including content, status, industry, tone, and timestamps.",
        annotations: { title: "Get Post", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: {
          type: "object",
          properties: {
            postId: { type: "string", description: "The unique post ID to retrieve. Get IDs from list_posts or create_draft." },
          },
          required: ["postId"],
        },
      },
      {
        name: "schedule_post",
        description: "Schedule a LinkedIn post to be published at the next available time slot. Provide content directly or reference an existing draft by post ID.",
        annotations: { title: "Schedule Post", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        inputSchema: {
          type: "object",
          properties: {
            content: { type: "string", description: "Post content to schedule. Required if postId is not provided." },
            postId: { type: "string", description: "Existing draft post ID to schedule. Required if content is not provided." },
            industry: { type: "string", description: "Industry context for the post." },
            tone: { type: "string", description: "Writing tone for the post." },
            posting_as: { type: "string", enum: ["personal", "organization"], description: "Post as personal profile or company page." },
            org_id: { type: "string", description: "LinkedIn organization ID for company page posting." },
          },
        },
      },
      {
        name: "post_now",
        description: "Immediately publish an existing post to LinkedIn. The post must already exist in Writio. This action is irreversible.",
        annotations: { title: "Post Now", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        inputSchema: {
          type: "object",
          properties: {
            postId: { type: "string", description: "The ID of the post to publish immediately to LinkedIn." },
          },
          required: ["postId"],
        },
      },
      {
        name: "list_queue",
        description: "List your upcoming scheduled posts in the publishing queue with status, scheduled time, and content preview.",
        annotations: { title: "List Queue", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: {
          type: "object",
          properties: {
            status: { type: "string", description: "Filter by status (e.g. 'pending', 'failed', 'published')." },
            limit: { type: "number", description: "Max entries to return (default: 50, max: 100)." },
          },
        },
      },
      {
        name: "get_next_slot",
        description: "Get the next available posting time slot in your weekly schedule.",
        annotations: { title: "Get Next Slot", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "get_schedule",
        description: "Get your weekly posting schedule showing all configured time slots for auto-publishing.",
        annotations: { title: "Get Schedule", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "retry_failed_post",
        description: "Retry a failed scheduled post by claiming a new time slot and re-attempting publication.",
        annotations: { title: "Retry Failed Post", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        inputSchema: {
          type: "object",
          properties: {
            queueEntryId: { type: "string", description: "Queue entry ID of the failed post. Find via list_queue with status 'failed'." },
          },
          required: ["queueEntryId"],
        },
      },
      {
        name: "get_dashboard",
        description: "Get Writio dashboard overview — total posts, queued count, subscription tier, usage stats, and LinkedIn connection status.",
        annotations: { title: "Get Dashboard", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "get_analytics",
        description: "Get detailed LinkedIn post analytics — impressions, likes, comments, reshares, engagement rate, and best posting times heatmap.",
        annotations: { title: "Get Analytics", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "get_followers",
        description: "Get your current LinkedIn follower count and last update timestamp.",
        annotations: { title: "Get Followers", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "get_usage",
        description: "Get your Writio account usage statistics and plan limits — posts remaining, drafts, remixes, and feature access.",
        annotations: { title: "Get Usage", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "get_inspirations",
        description: "Get curated LinkedIn post ideas — AI-generated content inspirations based on trending news tailored to your interests.",
        annotations: { title: "Get Inspirations", readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "use_inspiration_as_draft",
        description: "Convert a content inspiration into a LinkedIn post draft you can edit and schedule.",
        annotations: { title: "Use Inspiration as Draft", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        inputSchema: {
          type: "object",
          properties: {
            inspirationId: { type: "string", description: "The inspiration ID to convert. Get IDs from get_inspirations." },
          },
          required: ["inspirationId"],
        },
      },
      {
        name: "list_organizations",
        description: "List LinkedIn company pages you have admin access to and can post as.",
        annotations: { title: "List Organizations", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: {
          type: "object",
          properties: {
            refresh: { type: "boolean", description: "Force refresh from LinkedIn API instead of using cache." },
          },
        },
      },
      {
        name: "get_org_analytics",
        description: "Get analytics for a LinkedIn company page — impressions, clicks, likes, comments, follower counts, and top posts.",
        annotations: { title: "Get Org Analytics", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: {
          type: "object",
          properties: {
            orgId: { type: "string", description: "LinkedIn organization ID. Get IDs from list_organizations." },
            days: { type: "number", description: "Days to look back (default: 30, max: 365)." },
          },
          required: ["orgId"],
        },
      },
    ],
    prompts: [
      {
        name: "create-linkedin-post",
        description: "Step-by-step guide to create an optimized LinkedIn post with topic selection, hook generation, drafting, feedback, and scheduling.",
        arguments: [
          { name: "topic", description: "The topic for the LinkedIn post", required: true },
          { name: "tone", description: "Desired writing tone", required: false },
          { name: "industry", description: "Industry context", required: false },
        ],
      },
      {
        name: "weekly-content-plan",
        description: "Generate a weekly LinkedIn content plan with post ideas, hooks, and scheduling across your available time slots.",
        arguments: [
          { name: "industry", description: "Your industry", required: true },
          { name: "posts_per_week", description: "Posts per week (default: 4)", required: false },
          { name: "goals", description: "Content goals", required: false },
        ],
      },
      {
        name: "analyze-performance",
        description: "Analyze your LinkedIn posting performance with analytics data and get actionable recommendations.",
        arguments: [
          { name: "timeframe", description: "Analysis timeframe (e.g. 'last week', 'last month')", required: false },
        ],
      },
    ],
    resources: [
      { uri: "writio://schedule", name: "posting-schedule", description: "Your current weekly LinkedIn posting schedule.", mimeType: "application/json" },
      { uri: "writio://usage", name: "account-usage", description: "Your Writio account tier, usage stats, and plan limits.", mimeType: "application/json" },
      { uri: "writio://analytics", name: "analytics-summary", description: "LinkedIn analytics summary for the last 30 days.", mimeType: "application/json" },
      { uri: "writio://inspirations", name: "content-inspirations", description: "Curated LinkedIn post ideas based on trending news.", mimeType: "application/json" },
    ],
  });
}
