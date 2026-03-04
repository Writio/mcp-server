/**
 * Writio API Client
 *
 * Wraps the Writio REST API with typed methods.
 * All authenticated endpoints use Bearer token auth.
 */

export class WritioAPIClient {
  private baseUrl: string;
  private token: string;

  constructor(baseUrl: string, token: string) {
    // Strip trailing slash
    this.baseUrl = baseUrl.replace(/\/$/, "");

    // Enforce HTTPS to prevent token leakage over unencrypted connections
    if (
      this.baseUrl.startsWith("http://") &&
      !this.baseUrl.includes("localhost") &&
      !this.baseUrl.includes("127.0.0.1")
    ) {
      throw new Error(
        "WRITIO_API_URL must use HTTPS. Only localhost is allowed over HTTP."
      );
    }

    this.token = token;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    queryParams?: Record<string, string>
  ): Promise<T> {
    let url = `${this.baseUrl}${path}`;
    if (queryParams) {
      const params = new URLSearchParams(queryParams);
      url += `?${params.toString()}`;
    }

    const res = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.token}`,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    if (!res.ok) {
      const errorBody = await res.json().catch(() => ({}));
      const errorObj = errorBody as {
        error?: string;
        code?: string;
        limit?: number;
        used?: number;
      };

      // Surface helpful limit-reached messages for MCP users
      if (res.status === 402 || res.status === 403) {
        const code = errorObj.code || "";
        if (code === "POST_LIMIT_REACHED") {
          throw new Error(
            `You've reached the free plan limit of ${errorObj.limit} posts/month (${errorObj.used} used). Upgrade to Pro at https://app.writio.ai/settings/billing for unlimited posts.`
          );
        }
        if (code === "DRAFT_LIMIT_REACHED") {
          throw new Error(
            `You've reached the free plan limit of ${errorObj.limit} drafts (${errorObj.used} active). Delete old drafts or upgrade to Pro at https://app.writio.ai/settings/billing.`
          );
        }
        if (code === "REMIX_LIMIT_REACHED") {
          throw new Error(
            `You've reached the free plan limit of ${errorObj.limit} remixes/month (${errorObj.used} used). Upgrade to Pro at https://app.writio.ai/settings/billing for unlimited remixes.`
          );
        }
        if (code === "VIDEO_PRO_ONLY") {
          throw new Error(
            "Video posts are a Pro feature. Upgrade at https://app.writio.ai/settings/billing."
          );
        }
        if (code === "SCHEDULE_LIMIT") {
          throw new Error(
            "Free plan allows 1 posting slot per day. Upgrade to Pro at https://app.writio.ai/settings/billing for unlimited slots."
          );
        }
        if (res.status === 402) {
          throw new Error(
            `This feature requires a Pro subscription. Upgrade at https://app.writio.ai/settings/billing.`
          );
        }
      }

      const message =
        errorObj.error || `API error: ${res.status} ${res.statusText}`;
      throw new Error(message);
    }

    return res.json() as Promise<T>;
  }

  // ──────────────────────────────────────────────────────────────
  //  Posts
  // ──────────────────────────────────────────────────────────────

  async listPosts(status?: "draft" | "scheduled" | "published") {
    const params: Record<string, string> = {};
    if (status) params.status = status;
    return this.request<{ posts: Post[] }>("GET", "/api/posts", undefined, params);
  }

  async getPost(id: string) {
    return this.request<{ post: Post }>(
      "GET",
      `/api/posts/${encodeURIComponent(id)}`
    );
  }

  async createDraft(input: CreateDraftInput) {
    return this.request<{ postId: string; draftCount: number }>(
      "POST",
      "/api/posts",
      { ...input, status: "draft" }
    );
  }

  async getPostFeedback(input: {
    content: string;
    industry?: string;
    tone?: string;
    hasMedia?: boolean;
  }) {
    return this.request<{ suggestions: PostSuggestion[] }>(
      "POST",
      "/api/posts/feedback",
      input
    );
  }

  // ──────────────────────────────────────────────────────────────
  //  Content Generation
  // ──────────────────────────────────────────────────────────────

  async generateHooks(topic: string, levers?: string[]) {
    return this.request<{ hooks: HookResult[] }>("POST", "/api/generate-hooks", {
      topic,
      levers,
    });
  }

  async generateHashtags(description: string) {
    return this.request<{ hashtags: string[] }>(
      "POST",
      "/api/generate-hashtags",
      { description }
    );
  }

  async generateCarousel(topic: string, sections?: number) {
    return this.request<CarouselResult>("POST", "/api/generate-carousel", {
      topic,
      sections,
    });
  }

  async enhancePost(input: EnhancePostInput) {
    return this.request<{ content: string }>("POST", "/api/enhance-post", input);
  }

  // ──────────────────────────────────────────────────────────────
  //  Scheduling & Queue
  // ──────────────────────────────────────────────────────────────

  async getSchedule() {
    return this.request<{ schedule: TimeSlot[] }>("GET", "/api/schedule");
  }

  async schedulePost(input: SchedulePostInput) {
    return this.request<{ queueEntryId: string; scheduledTime: string }>(
      "POST",
      "/api/schedule/assign",
      input
    );
  }

  async postNow(postId: string) {
    return this.request<{ ok: boolean }>("POST", "/api/schedule/post-now", {
      postId,
    });
  }

  async retryFailedPost(queueEntryId: string) {
    return this.request<{ ok: boolean }>("POST", "/api/schedule/retry", {
      queueEntryId,
    });
  }

  async listQueueEntries(status?: string, limit?: number) {
    const params: Record<string, string> = {};
    if (status) params.status = status;
    if (limit) params.limit = String(limit);
    return this.request<{ queueEntries: QueueEntry[] }>(
      "GET",
      "/api/queue-entries",
      undefined,
      params
    );
  }

  async getNextSlot() {
    return this.request<{ nextSlot: { datetime: string }; futureCount: number }>(
      "GET",
      "/api/slots/next"
    );
  }

  // ──────────────────────────────────────────────────────────────
  //  Analytics
  // ──────────────────────────────────────────────────────────────

  async getAnalytics() {
    return this.request<AnalyticsResponse>("GET", "/api/analytics");
  }

  async getCommunityAnalytics() {
    return this.request<CommunityAnalytics>("GET", "/api/community-analytics");
  }

  async getOrgAnalytics(orgId: string, days?: number) {
    const params: Record<string, string> = { orgId };
    if (days) params.days = String(days);
    return this.request<OrgAnalyticsResponse>(
      "GET",
      "/api/org-analytics",
      undefined,
      params
    );
  }

  async getFollowerCount() {
    return this.request<{ count: number; timestamp: string }>(
      "GET",
      "/api/community-followers"
    );
  }

  async getLinkedInOrgs(refresh?: boolean) {
    const params: Record<string, string> = {};
    if (refresh) params.refresh = "1";
    return this.request<{
      organizations: LinkedInOrgInfo[];
      cached: boolean;
    }>("GET", "/api/linkedin-orgs", undefined, params);
  }

  // ──────────────────────────────────────────────────────────────
  //  Account & Usage
  // ──────────────────────────────────────────────────────────────

  async getUsage() {
    return this.request<UsageResponse>("GET", "/api/usage");
  }

  async getLinkedInConnection() {
    return this.request<{ connected: boolean }>(
      "GET",
      "/api/linkedin-connection"
    );
  }

  // ──────────────────────────────────────────────────────────────
  //  Inspirations & Stories
  // ──────────────────────────────────────────────────────────────

  async getInspirations() {
    return this.request<{ inspirations: Inspiration[] }>(
      "GET",
      "/api/inspirations"
    );
  }

  async useInspirationAsDraft(inspirationId: string) {
    return this.request<{ draftId: string }>(
      "POST",
      "/api/inspirations/use-as-draft",
      { inspiration_id: inspirationId }
    );
  }

  async getStories() {
    return this.request<{ stories: Story[] }>("GET", "/api/stories");
  }
}

// ──────────────────────────────────────────────────────────────
//  Types
// ──────────────────────────────────────────────────────────────

export interface Post {
  id: string;
  content: string | null;
  industry: string | null;
  tone: string | null;
  status: string | null;
  media_type: string | null;
  media_urls: string[] | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface CreateDraftInput {
  content: string;
  industry?: string;
  tone?: string;
}

export interface EnhancePostInput {
  postContent: string;
  industry?: string;
  tone?: string;
  preset?: string;
  useEmojis?: boolean;
  includeHashtags?: boolean;
}

export interface SchedulePostInput {
  content: string;
  industry?: string;
  tone?: string;
  mediaUrl?: string;
  mediaType?: string;
  postId?: string;
}

export interface HookResult {
  text: string;
  analysis?: {
    overall_score: number;
    levers: Record<string, { active: boolean; strength: string }>;
  };
}

export interface CarouselResult {
  intro: { title: string; description: string };
  sections: { title: string; text: string }[];
  outro: { title: string; description: string };
}

export interface TimeSlot {
  day: string;
  time: string;
}

export interface QueueEntry {
  id: string;
  post_id: string | null;
  scheduled_datetime: string;
  status: string | null;
  posts: Post | null;
}

export interface PostSuggestion {
  category: string;
  suggestion: string;
  priority: string;
}

export interface AnalyticsResponse {
  totalPosts: number;
  queuedPosts: number;
  [key: string]: unknown;
}

export interface CommunityAnalytics {
  days: number;
  aggregates: {
    impressions: number;
    likes: number;
    comments: number;
    reshares: number;
    totalEngagement: number;
    engagementRate: number;
  };
  results: {
    postId: string;
    contentPreview: string;
    impressions: number;
    likes: number;
    comments: number;
    reshares: number;
  }[];
  heatmap: {
    bestSlots: { day: number; hour: number; score: number }[];
  };
}

export interface UsageResponse {
  tier: string;
  usage: Record<string, number>;
  limits: Record<string, number>;
}

export interface Inspiration {
  id: string;
  title: string;
  summary: string;
  angle: string;
  source_url?: string;
}

export interface Story {
  id: string;
  title: string;
  content: unknown;
  created_at: string;
}

export interface OrgAnalyticsResponse {
  orgId: string;
  days: number;
  shareStats: {
    totalShareCount: number;
    uniqueImpressionsCount: number;
    shareCount: number;
    clickCount: number;
    likeCount: number;
    commentCount: number;
    engagement: number;
  };
  followerStats: {
    organicFollowerCount: number;
    paidFollowerCount: number;
    totalFollowerCount: number;
  };
  topPosts: {
    postId: string;
    contentPreview: string;
    impressions: number;
    likes: number;
    comments: number;
    clicks: number;
  }[];
}

export interface LinkedInOrgInfo {
  orgId: string;
  orgName: string;
  orgLogoUrl: string | null;
  orgVanityName: string | null;
}
