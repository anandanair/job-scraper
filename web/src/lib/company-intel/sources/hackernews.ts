import { CompanyCommunityItem } from "@/types";
import { EntityContext, isAmbiguousCompanyName, isValidCompanyIntelItem } from "../validators";

const ALGOLIA_SEARCH_BY_DATE = "https://hn.algolia.com/api/v1/search_by_date";
const FIREBASE_ITEM = "https://hacker-news.firebaseio.com/v0/item";

function stripHtmlTags(raw: string): string {
  return (raw || "")
    .replace(/<p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fetches validated Hacker News stories from the last N days (default 30).
 * Free Algolia JSON API; zero auth required.
 */
export async function fetchHackerNewsPulse(
  ctx: EntityContext,
  lookbackDays: number = 30
): Promise<CompanyCommunityItem[]> {
  if (!ctx.cleanName || ctx.cleanName.length < 2) return [];

  const sinceUnix = Math.floor(Date.now() / 1000) - lookbackDays * 86400;
  // For ambiguous names with a known domain, query both domain and quoted company name
  const queryText =
    isAmbiguousCompanyName(ctx.cleanName) && ctx.domain
      ? `${ctx.domain}`
      : `"${ctx.cleanName}"`;

  const params = new URLSearchParams({
    query: queryText,
    tags: "story",
    numericFilters: `created_at_i>${sinceUnix},points>=3`,
    hitsPerPage: "20",
  });

  try {
    const res = await fetch(`${ALGOLIA_SEARCH_BY_DATE}?${params.toString()}`, {
      headers: { "User-Agent": "Shortlisted/2.0 (Company Intelligence)" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];

    const data = await res.json();
    const hits: any[] = Array.isArray(data?.hits) ? data.hits : [];
    const verified: CompanyCommunityItem[] = [];
    const seenIds = new Set<string>();

    for (const hit of hits) {
      const id = String(hit.objectID || "");
      if (!id || seenIds.has(id)) continue;

      const title = String(hit.title || "").trim();
      const storyUrl = String(hit.url || `https://news.ycombinator.com/item?id=${id}`);
      const hnUrl = `https://news.ycombinator.com/item?id=${id}`;
      const storyText = stripHtmlTags(String(hit.story_text || ""));
      const points = typeof hit.points === "number" ? hit.points : 0;
      const commentsCount = typeof hit.num_comments === "number" ? hit.num_comments : 0;

      const isValid = isValidCompanyIntelItem(
        {
          source: "hackernews",
          title,
          snippet: storyText || storyUrl,
          url: storyUrl,
          points,
          commentsCount,
        },
        ctx
      );
      if (!isValid) continue;

      seenIds.add(id);
      verified.push({
        id: `hn_${id}`,
        source: "hackernews",
        title,
        url: hnUrl,
        snippet: storyText ? storyText.slice(0, 320) : `External link: ${storyUrl}`,
        published_at: hit.created_at ? String(hit.created_at).slice(0, 10) : null,
        author: hit.author ? String(hit.author) : null,
        points,
        comments_count: commentsCount,
      });
    }

    // Rank by points + comments descending, keep top 5
    verified.sort(
      (a, b) =>
        ((b.points ?? 0) + (b.comments_count ?? 0) * 2) -
        ((a.points ?? 0) + (a.comments_count ?? 0) * 2)
    );
    return verified.slice(0, 5);
  } catch {
    return [];
  }
}

/**
 * Stage 2 enrichment: pulls the top-level comment from HN Firebase API for the top 3 stories.
 */
export async function enrichHackerNewsComments(
  items: CompanyCommunityItem[]
): Promise<CompanyCommunityItem[]> {
  if (items.length === 0) return items;

  const targets = items.slice(0, 3);
  await Promise.all(
    targets.map(async (item) => {
      const numericId = item.id.replace(/^hn_/, "");
      if (!/^\d+$/.test(numericId)) return;

      try {
        const storyRes = await fetch(`${FIREBASE_ITEM}/${numericId}.json`, {
          signal: AbortSignal.timeout(4000),
        });
        if (!storyRes.ok) return;
        const storyData = await storyRes.json();
        const kids: number[] = Array.isArray(storyData?.kids) ? storyData.kids : [];
        if (kids.length === 0) return;

        // Check first 3 top-level kids until we find a non-deleted comment with substance
        for (const kidId of kids.slice(0, 3)) {
          const cRes = await fetch(`${FIREBASE_ITEM}/${kidId}.json`, {
            signal: AbortSignal.timeout(3500),
          });
          if (!cRes.ok) continue;
          const cData = await cRes.json();
          if (!cData || cData.deleted || cData.dead || !cData.text) continue;
          const cleanText = stripHtmlTags(String(cData.text));
          if (cleanText.length < 30) continue;

          item.top_comment = {
            author: String(cData.by || "hn_user"),
            text: cleanText.slice(0, 380),
            url: `https://news.ycombinator.com/item?id=${kidId}`,
          };
          break;
        }
      } catch {
        // non-fatal
      }
    })
  );

  return items;
}
