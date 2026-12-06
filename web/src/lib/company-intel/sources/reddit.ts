import { createBrowserHttpClient } from "@/lib/impit-client";
import * as cheerio from "cheerio";
import { CompanyCommunityItem } from "@/types";
import { EntityContext, isValidCompanyIntelItem } from "../validators";

const browserClient = createBrowserHttpClient({ label: "CompanyIntel:Reddit" });
const REDDIT_BASE = "https://www.reddit.com";

interface RawRedditPost {
  id: string;
  title: string;
  url: string;
  subreddit: string;
  score: number;
  commentsCount: number;
  publishedAt: string | null;
}

function parseShredditSearchHtml(html: string): RawRedditPost[] {
  const $ = cheerio.load(html);
  const posts: RawRedditPost[] = [];

  $("search-telemetry-tracker").each((_, el) => {
    const rawCtx = $(el).attr("data-faceplate-tracking-context");
    if (!rawCtx) return;

    try {
      const ctx = JSON.parse(rawCtx);
      const post = ctx?.post;
      if (!post?.id || !post?.title) return;

      const container = $(el).closest("div, faceplates-tracker, article").parent();
      const href =
        $(el).find('a[data-testid="post-title"]').attr("href") ||
        post.url ||
        (post.subreddit && post.id ? `/r/${post.subreddit}/comments/${String(post.id).replace(/^t3_/, "")}/` : "");

      const fullUrl = href.startsWith("http")
        ? href
        : href.startsWith("/")
          ? `${REDDIT_BASE}${href}`
          : "";
      if (!fullUrl) return;

      const timeAttr =
        $(el).find("faceplate-timeago").attr("ts") ||
        container.find("faceplate-timeago").first().attr("ts") ||
        null;

      let score = typeof post.score === "number" ? post.score : 0;
      let commentsCount = typeof post.number_comments === "number" ? post.number_comments : 0;

      container.find("faceplate-number").each((__, numEl) => {
        const val = parseInt($(numEl).attr("number") || "0", 10);
        const siblingText = ($(numEl).parent().text() || "").toLowerCase();
        if (siblingText.includes("vote") && !score) score = val;
        if (siblingText.includes("comment") && !commentsCount) commentsCount = val;
      });

      posts.push({
        id: String(post.id).replace(/^t3_/, ""),
        title: String(post.title).replace(/\s+/g, " ").trim(),
        url: fullUrl,
        subreddit: String(post.subreddit || "").replace(/^r\//i, ""),
        score,
        commentsCount,
        publishedAt: timeAttr ? String(timeAttr).slice(0, 10) : null,
      });
    } catch {
      // skip malformed tracking context
    }
  });

  // Fallback parser if tracking JSON shape shifts
  if (posts.length === 0) {
    $('a[data-testid="post-title"]').each((_, el) => {
      const title = $(el).text().replace(/\s+/g, " ").trim();
      const href = $(el).attr("href") || "";
      const m = href.match(/\/r\/([^/]+)\/comments\/([^/]+)/);
      if (!title || !m) return;
      posts.push({
        id: m[2],
        title,
        url: href.startsWith("http") ? href : `${REDDIT_BASE}${href}`,
        subreddit: m[1],
        score: 3, // neutral pass to let hydration/comment check inspect
        commentsCount: 0,
        publishedAt: null,
      });
    });
  }

  return posts;
}

async function fetchShredditQuery(query: string, timeframe: "month" | "year" = "month"): Promise<RawRedditPost[]> {
  const params = new URLSearchParams({
    q: query,
    type: "posts",
    sort: "relevance",
    t: timeframe,
  });
  const url = `${REDDIT_BASE}/svc/shreddit/search/?${params.toString()}`;
  try {
    const res = await browserClient.fetch(url, {
      signal: AbortSignal.timeout(7000),
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    if (!html || html.includes("blocked by network security")) return [];
    return parseShredditSearchHtml(html);
  } catch {
    return [];
  }
}

async function hydrateThreadBodyAndTopComment(post: RawRedditPost): Promise<{
  snippet: string;
  score: number;
  commentsCount: number;
  topComment: CompanyCommunityItem["top_comment"];
} | null> {
  const jsonUrl = `${REDDIT_BASE}/comments/${post.id}.json?limit=5&sort=top`;
  try {
    const res = await browserClient.fetch(jsonUrl, {
      signal: AbortSignal.timeout(6000),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || data.length < 1) return null;

    const postData = data[0]?.data?.children?.[0]?.data;
    const selftext = String(postData?.selftext || "").replace(/\s+/g, " ").trim();
    const score = typeof postData?.score === "number" ? postData.score : post.score;
    const commentsCount =
      typeof postData?.num_comments === "number" ? postData.num_comments : post.commentsCount;

    let topComment: CompanyCommunityItem["top_comment"] = null;
    const commentsList = Array.isArray(data[1]?.data?.children) ? data[1].data.children : [];
    for (const c of commentsList) {
      const cd = c?.data;
      if (!cd || c.kind !== "t1") continue;
      const author = String(cd.author || "");
      const body = String(cd.body || "").replace(/\s+/g, " ").trim();
      if (
        !author ||
        author === "[deleted]" ||
        author.toLowerCase().includes("automoderator") ||
        body.length < 25 ||
        body === "[removed]" ||
        body === "[deleted]"
      ) {
        continue;
      }
      topComment = {
        author: `u/${author}`,
        text: body.slice(0, 380),
        score: typeof cd.score === "number" ? cd.score : null,
        url: cd.permalink ? `${REDDIT_BASE}${cd.permalink}` : post.url,
      };
      break;
    }

    return {
      snippet: selftext ? selftext.slice(0, 340) : post.title,
      score,
      commentsCount,
      topComment,
    };
  } catch {
    return null;
  }
}

/**
 * Stage 2 only: Keyless Reddit search with strict 5-layer employer validation.
 * Returns [] if no thread clears the strict validation & engagement floor.
 */
export async function fetchValidatedRedditPulse(
  ctx: EntityContext
): Promise<CompanyCommunityItem[]> {
  if (!ctx.cleanName || ctx.cleanName.length < 2) return [];

  const q1 = `"${ctx.cleanName}" ("working at" OR "culture" OR "interview" OR "layoffs" OR "salary" OR "engineering")`;
  const q2 = ctx.location
    ? `"${ctx.cleanName}" ${ctx.location.split(",")[0].trim()} (job OR interview OR review OR salary OR working)`
    : `"${ctx.cleanName}" (glassdoor OR "work life" OR "software engineer")`;

  const [posts1, posts2] = await Promise.all([
    fetchShredditQuery(q1, "month"),
    fetchShredditQuery(q2, "month"),
  ]);

  const deduped = new Map<string, RawRedditPost>();
  for (const p of [...posts1, ...posts2]) {
    if (!deduped.has(p.id)) deduped.set(p.id, p);
  }

  // Hydrate top 6 candidates so validation inspects real body + real score/comment counts
  const candidates = Array.from(deduped.values()).slice(0, 6);
  const validated: CompanyCommunityItem[] = [];

  await Promise.all(
    candidates.map(async (post) => {
      const hydrated = await hydrateThreadBodyAndTopComment(post);
      const snippet = hydrated?.snippet || post.title;
      const score = hydrated?.score ?? post.score;
      const commentsCount = hydrated?.commentsCount ?? post.commentsCount;

      const passes = isValidCompanyIntelItem(
        {
          source: "reddit",
          title: post.title,
          snippet,
          url: post.url,
          subreddit: post.subreddit,
          points: score,
          commentsCount,
        },
        ctx
      );

      if (!passes) return;

      validated.push({
        id: `reddit_${post.id}`,
        source: "reddit",
        title: post.title,
        url: post.url,
        snippet,
        published_at: post.publishedAt,
        subreddit: post.subreddit,
        points: score,
        comments_count: commentsCount,
        top_comment: hydrated?.topComment || null,
      });
    })
  );

  validated.sort(
    (a, b) =>
      ((b.points ?? 0) + (b.comments_count ?? 0) * 2) -
      ((a.points ?? 0) + (a.comments_count ?? 0) * 2)
  );
  return validated.slice(0, 4);
}
