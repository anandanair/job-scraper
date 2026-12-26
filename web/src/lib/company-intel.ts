import { SupabaseClient } from "@supabase/supabase-js";
import { CompanyProfile, CompanyPulseData, HiringSnapshot } from "@/types";
import { createSupabaseStaticClient } from "@/utils/supabase/server";
import {
  cleanCompanyName,
  EntityContext,
  extractRiskSignals,
  isValidCompanyIntelItem,
} from "./company-intel/validators";
import { extractRatingAndReviews, RungHealth, searchKeylessWeb } from "./company-intel/web-search";
import { resolveCompanyEntity } from "./company-intel/entity-resolve";
import { enrichHackerNewsComments, fetchHackerNewsPulse } from "./company-intel/sources/hackernews";
import { fetchValidatedRedditPulse } from "./company-intel/sources/reddit";
import { fetchCompanyGitHubActivity } from "./company-intel/sources/github";
import { fetchCompanyHiringSnapshot } from "./company-intel/sources/ats-hiring";
import { synthesizeCompanyDossier } from "./company-intel/dossier";

export { cleanCompanyName };

const EVERGREEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days for Glassdoor & firmographics
const PULSE_TTL_MS = 7 * 24 * 60 * 60 * 1000;      // 7 days for 30-day pulse & deep dossier

export interface CompanyIntelCallContext {
  applicationUrl?: string | null;
  jobTitle?: string | null;
}

function isWithinTtl(isoDate: string | null | undefined, ttlMs: number): boolean {
  if (!isoDate) return false;
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < ttlMs;
}

function buildEntityContext(
  cleanName: string,
  location: string,
  resolved: {
    aliases?: string[];
    domain?: string | null;
    industry?: string | null;
    atsProvider?: string | null;
    atsSlug?: string | null;
  },
  context?: CompanyIntelCallContext
): EntityContext {
  return {
    cleanName,
    aliases: resolved.aliases || [],
    domain: resolved.domain || null,
    location,
    industry: resolved.industry || null,
    jobTitle: context?.jobTitle || null,
    atsProvider: resolved.atsProvider || null,
    atsSlug: resolved.atsSlug || null,
  };
}

function rowToCompanyProfile(
  row: any,
  cleanName: string,
  flags: { isCached: boolean; isDeepCached: boolean }
): CompanyProfile {
  return {
    company_name: cleanName,
    domain: row.domain ?? null,
    ticker: row.ticker ?? null,
    industry: row.industry ?? null,
    size_band: row.size_band ?? null,
    headquarters: row.headquarters ?? null,
    glassdoor_rating: row.glassdoor_rating ? Number(row.glassdoor_rating) : null,
    glassdoor_reviews_count: row.glassdoor_reviews_count ? Number(row.glassdoor_reviews_count) : null,
    culture_summary: row.culture_summary ?? null,
    source_snippets: Array.isArray(row.source_snippets) ? row.source_snippets : [],
    pulse_data: (row.pulse_data && Object.keys(row.pulse_data).length > 0 ? row.pulse_data : null) as CompanyPulseData | null,
    hiring_snapshot: (row.hiring_snapshot && Object.keys(row.hiring_snapshot).length > 0 ? row.hiring_snapshot : null) as HiringSnapshot | null,
    dossier: row.dossier && Object.keys(row.dossier).length > 0 ? row.dossier : null,
    pulse_updated_at: row.pulse_updated_at ?? null,
    deep_updated_at: row.deep_updated_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    is_cached: flags.isCached,
    is_deep_cached: flags.isDeepCached,
  };
}

async function fetchRowByKey(supabase: SupabaseClient, cacheKey: string): Promise<any | null> {
  try {
    const { data, error } = await supabase
      .from("company_profiles")
      .select("*")
      .eq("company_name", cacheKey)
      .maybeSingle();
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

/** What was found about a company earlier, for any of its jobs. Never looks anything up. */
export async function getSavedCompanyProfile(supabase: SupabaseClient, companyName: string | null | undefined): Promise<CompanyProfile | null> {
  const cleanName = cleanCompanyName(companyName ?? "");
  if (cleanName.length < 2) return null;
  const row = await fetchRowByKey(supabase, cleanName.toLowerCase());
  return row ? rowToCompanyProfile(row, cleanName, { isCached: true, isDeepCached: isWithinTtl(row.deep_updated_at, PULSE_TTL_MS) }) : null;
}

async function upsertProfileRow(
  supabase: SupabaseClient,
  cacheKey: string,
  payload: Record<string, any>
): Promise<void> {
  try {
    await supabase.from("company_profiles").upsert(
      {
        company_name: cacheKey,
        ...payload,
      },
      { onConflict: "company_name" }
    );
  } catch (err: any) {
    console.warn(`[CompanyIntel] Failed to cache profile for "${cacheKey}":`, err?.message || err);
  }
}

/**
 * Stage 1 (Fast Scoring Intel):
 * Runs Wikidata/URL entity resolution, resilient 3-rung Glassdoor + 30-day news search,
 * and Hacker News 30-day story pulse. Deliberately excludes Reddit to prevent noise in scoring.
 */
export async function getCompanyIntelligence(
  companyName: string,
  location: string = "Singapore",
  customSupabaseClient?: SupabaseClient | null,
  forceLive: boolean = false,
  context?: CompanyIntelCallContext
): Promise<CompanyProfile | null> {
  if (!companyName || typeof companyName !== "string") return null;

  const cleanName = cleanCompanyName(companyName);
  if (!cleanName || cleanName.length < 2) return null;

  const supabase = customSupabaseClient || createSupabaseStaticClient();
  const cacheKey = cleanName.toLowerCase();

  const cached = !forceLive ? await fetchRowByKey(supabase, cacheKey) : await fetchRowByKey(supabase, cacheKey);

  const hasEvergreenContent = Boolean(
    cached &&
      (cached.glassdoor_rating ||
        (Array.isArray(cached.source_snippets) && cached.source_snippets.length >= 2) ||
        (cached.culture_summary && cached.culture_summary.length > 50))
  );
  const evergreenFresh = !forceLive && hasEvergreenContent && isWithinTtl(cached?.updated_at, EVERGREEN_TTL_MS);
  const pulseFresh = !forceLive && isWithinTtl(cached?.pulse_updated_at, PULSE_TTL_MS);

  if (evergreenFresh && pulseFresh && cached) {
    return rowToCompanyProfile(cached, cleanName, {
      isCached: true,
      isDeepCached: isWithinTtl(cached.deep_updated_at, PULSE_TTL_MS),
    });
  }

  console.log(`[CompanyIntel] Stage 1 fetch for "${cleanName}" (evergreenFresh=${evergreenFresh}, pulseFresh=${pulseFresh})...`);

  // Resolve entity hints (URL + Wikidata) when needed
  const resolved = await resolveCompanyEntity(companyName, context?.applicationUrl);
  const effectiveDomain = resolved.domain || cached?.domain || null;
  const effectiveIndustry = resolved.industry || cached?.industry || null;
  const effectiveHq = resolved.headquarters || cached?.headquarters || null;
  const effectiveTicker = resolved.ticker || cached?.ticker || null;

  const entityCtx = buildEntityContext(
    cleanName,
    location,
    { ...resolved, domain: effectiveDomain, industry: effectiveIndustry },
    context
  );

  const cleanLoc = (location || "Singapore").split(",")[0].trim();
  const rungHealth = new RungHealth();

  // 1. Evergreen Glassdoor / Employer Reviews (when stale)
  const fetchEvergreen = async () => {
    if (evergreenFresh && cached) {
      return {
        glassdoorRating: cached.glassdoor_rating ? Number(cached.glassdoor_rating) : null,
        glassdoorReviewsCount: cached.glassdoor_reviews_count ? Number(cached.glassdoor_reviews_count) : null,
        snippets: Array.isArray(cached.source_snippets) ? cached.source_snippets : [],
        cultureSummary: cached.culture_summary || null,
      };
    }

    const q1 = `"${cleanName}" company reviews glassdoor`;
    const q2 = `"${cleanName}" ${cleanLoc} reviews glassdoor rating`;
    const [res1, res2] = await Promise.all([
      searchKeylessWeb(q1, { freshness: "any", health: rungHealth, limit: 8 }),
      searchKeylessWeb(q2, { freshness: "any", health: rungHealth, limit: 8 }),
    ]);

    const seenUrls = new Set<string>();
    const snippets: Array<{ title: string; snippet: string; link: string }> = [];
    let glassdoorRating: number | null = null;
    let glassdoorReviewsCount: number | null = null;

    for (const item of [...res1, ...res2]) {
      if (snippets.length >= 8) break;
      const valid = isValidCompanyIntelItem(
        {
          source: "glassdoor",
          title: item.title,
          snippet: item.snippet,
          url: item.link,
        },
        entityCtx
      );
      if (!valid) continue;

      const normUrl = item.link.replace(/^https?:\/\//i, "").replace(/\/$/, "");
      if (seenUrls.has(normUrl)) continue;
      seenUrls.add(normUrl);

      snippets.push({ title: item.title, snippet: item.snippet, link: item.link });

      if (!glassdoorRating || !glassdoorReviewsCount) {
        const extracted = extractRatingAndReviews(`${item.title} ${item.snippet}`);
        if (!glassdoorRating && extracted.rating) glassdoorRating = extracted.rating;
        if (!glassdoorReviewsCount && extracted.reviewsCount) glassdoorReviewsCount = extracted.reviewsCount;
      }
    }

    const cultureSummary =
      snippets.length > 0
        ? snippets
            .slice(0, 4)
            .map((s) => s.snippet)
            .join(" ")
            .slice(0, 500)
        : null;

    return { glassdoorRating, glassdoorReviewsCount, snippets, cultureSummary };
  };

  // 2. Last 30 Days News / Risk + Hacker News (when stale)
  const fetchPulse = async () => {
    if (pulseFresh && cached?.pulse_data && Object.keys(cached.pulse_data).length > 0) {
      return cached.pulse_data as CompanyPulseData;
    }

    const newsQuery = `"${cleanName}" (layoffs OR "hiring freeze" OR funding OR restructuring OR acquisition OR engineering)`;
    const [rawNews, hnStories] = await Promise.all([
      searchKeylessWeb(newsQuery, { freshness: "month", health: rungHealth, limit: 10 }),
      fetchHackerNewsPulse(entityCtx, 30),
    ]);

    const seenNews = new Set<string>();
    const verifiedNews = [];
    for (const item of rawNews) {
      if (verifiedNews.length >= 5) break;
      const valid = isValidCompanyIntelItem(
        {
          source: "news",
          title: item.title,
          snippet: item.snippet,
          url: item.link,
        },
        entityCtx
      );
      if (!valid) continue;

      const normUrl = item.link.replace(/^https?:\/\//i, "").replace(/\/$/, "");
      if (seenNews.has(normUrl)) continue;
      seenNews.add(normUrl);

      verifiedNews.push({
        id: `news_${verifiedNews.length + 1}`,
        source: "news" as const,
        title: item.title,
        url: item.link,
        snippet: item.snippet.slice(0, 320),
        published_at: item.date || null,
      });
    }

    const existingDeepReddit = Array.isArray(cached?.pulse_data?.reddit_threads)
      ? cached.pulse_data.reddit_threads
      : [];
    const existingGh = cached?.pulse_data?.github_activity || null;

    const allForRisks = [...verifiedNews, ...hnStories, ...existingDeepReddit];
    return {
      news: verifiedNews,
      hn_stories: hnStories,
      reddit_threads: forceLive ? [] : existingDeepReddit,
      github_activity: forceLive ? null : existingGh,
      risk_signals: extractRiskSignals(allForRisks),
      entity_confidence: resolved.confidence,
    } satisfies CompanyPulseData;
  };

  const [evergreen, pulseData] = await Promise.all([fetchEvergreen(), fetchPulse()]);
  const nowIso = new Date().toISOString();

  const profile: CompanyProfile = {
    company_name: cleanName,
    domain: effectiveDomain,
    ticker: effectiveTicker,
    industry: effectiveIndustry,
    size_band: cached?.size_band ?? null,
    headquarters: effectiveHq,
    glassdoor_rating: evergreen.glassdoorRating,
    glassdoor_reviews_count: evergreen.glassdoorReviewsCount,
    culture_summary: evergreen.cultureSummary,
    source_snippets: evergreen.snippets,
    pulse_data: pulseData,
    hiring_snapshot: cached?.hiring_snapshot && Object.keys(cached.hiring_snapshot).length > 0 ? cached.hiring_snapshot : null,
    dossier: forceLive ? null : (cached?.dossier && Object.keys(cached.dossier).length > 0 ? cached.dossier : null),
    pulse_updated_at: pulseFresh ? (cached?.pulse_updated_at ?? nowIso) : nowIso,
    deep_updated_at: forceLive ? null : (cached?.deep_updated_at ?? null),
    updated_at: evergreenFresh ? (cached?.updated_at ?? nowIso) : nowIso,
    is_cached: evergreenFresh && pulseFresh,
    is_deep_cached: !forceLive && isWithinTtl(cached?.deep_updated_at, PULSE_TTL_MS),
  };

  await upsertProfileRow(supabase, cacheKey, {
    domain: profile.domain,
    ticker: profile.ticker,
    industry: profile.industry,
    headquarters: profile.headquarters,
    glassdoor_rating: profile.glassdoor_rating,
    glassdoor_reviews_count: profile.glassdoor_reviews_count,
    culture_summary: profile.culture_summary,
    source_snippets: profile.source_snippets,
    pulse_data: profile.pulse_data,
    pulse_updated_at: profile.pulse_updated_at,
    ...(forceLive ? { dossier: {}, deep_updated_at: null } : {}),
    updated_at: profile.updated_at,
  });

  return profile;
}

/**
 * Stage 2 (Deep On-Demand Dossier):
 * Ensures Stage 1 is fresh, then adds strictly-validated Reddit threads + comments,
 * HN comments, GitHub org activity, ATS Hiring Signals, and a 7-day cached AI Dossier.
 */
export async function getDeepCompanyIntelligence(
  companyName: string,
  location: string = "Singapore",
  customSupabaseClient?: SupabaseClient | null,
  forceLive: boolean = false,
  context?: CompanyIntelCallContext
): Promise<CompanyProfile | null> {
  if (!companyName || typeof companyName !== "string") return null;

  const cleanName = cleanCompanyName(companyName);
  if (!cleanName || cleanName.length < 2) return null;

  const supabase = customSupabaseClient || createSupabaseStaticClient();
  const cacheKey = cleanName.toLowerCase();

  // Check if deep dossier is already fresh
  if (!forceLive) {
    const cached = await fetchRowByKey(supabase, cacheKey);
    if (cached && isWithinTtl(cached.deep_updated_at, PULSE_TTL_MS)) {
      return rowToCompanyProfile(cached, cleanName, {
        isCached: isWithinTtl(cached.updated_at, EVERGREEN_TTL_MS),
        isDeepCached: true,
      });
    }
  }

  // Ensure Stage 1 baseline is populated first
  const stage1 = await getCompanyIntelligence(
    companyName,
    location,
    supabase,
    forceLive,
    context
  );
  if (!stage1) return null;

  console.log(`[CompanyIntel] Stage 2 deep research for "${cleanName}"...`);

  const resolved = await resolveCompanyEntity(companyName, context?.applicationUrl);
  const entityCtx = buildEntityContext(
    cleanName,
    location,
    {
      ...resolved,
      domain: stage1.domain || resolved.domain,
      industry: stage1.industry || resolved.industry,
    },
    context
  );

  const stage1Hn = stage1.pulse_data?.hn_stories || [];
  const stage1News = stage1.pulse_data?.news || [];

  const [enrichedHn, redditThreads, githubActivity, hiringSnapshot] = await Promise.all([
    enrichHackerNewsComments([...stage1Hn]),
    fetchValidatedRedditPulse(entityCtx),
    fetchCompanyGitHubActivity(entityCtx),
    fetchCompanyHiringSnapshot(entityCtx),
  ]);

  const combinedItems = [...stage1News, ...enrichedHn, ...redditThreads];
  const mergedPulse: CompanyPulseData = {
    news: stage1News,
    hn_stories: enrichedHn,
    reddit_threads: redditThreads,
    github_activity: githubActivity,
    risk_signals: extractRiskSignals(combinedItems),
    entity_confidence: stage1.pulse_data?.entity_confidence || resolved.confidence,
  };

  let sizeBand = stage1.size_band || null;
  if (!sizeBand && hiringSnapshot?.total_open_roles) {
    sizeBand =
      hiringSnapshot.total_open_roles >= 150
        ? "Large Enterprise"
        : hiringSnapshot.total_open_roles >= 30
          ? "Growth / Mid-Market"
          : "Startup / Lean";
  }

  const enrichedProfile: CompanyProfile = {
    ...stage1,
    size_band: sizeBand,
    pulse_data: mergedPulse,
    hiring_snapshot: hiringSnapshot,
  };

  // Synthesize cached AI dossier (gracefully null if LLM is unconfigured or fails)
  const dossier = await synthesizeCompanyDossier(enrichedProfile, location);
  const nowIso = new Date().toISOString();

  enrichedProfile.dossier = dossier;
  enrichedProfile.deep_updated_at = nowIso;
  enrichedProfile.is_deep_cached = false;

  await upsertProfileRow(supabase, cacheKey, {
    size_band: enrichedProfile.size_band,
    pulse_data: enrichedProfile.pulse_data,
    hiring_snapshot: enrichedProfile.hiring_snapshot || {},
    dossier: enrichedProfile.dossier || {},
    pulse_updated_at: enrichedProfile.pulse_updated_at || nowIso,
    deep_updated_at: nowIso,
    updated_at: enrichedProfile.updated_at || nowIso,
  });

  return enrichedProfile;
}
