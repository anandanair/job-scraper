import { ScrapedJob, CareersFutureConfig, CandidateJob, FunnelHooks } from "./types";
import { convertHtmlToMarkdown } from "./html-to-markdown";
import { SupabaseClient } from "@supabase/supabase-js";
import { getExistingJobsCache } from "./supabase-utils";
import { triageLinkedInCandidates } from "./linkedin-triage";
import { careersFutureJobUrl, recordTriage, recordWinners } from "../sightings/funnel-record";
import type { QueryCandidateBatch } from "./title-relevance";
import type { DreamJobProfile, LinkedInRelevanceStrictness, Resume } from "@/types";
import type { SearchPlan } from "../plan/types";

const CF_SUGGESTIONS_URL = "https://api.mycareersfuture.gov.sg/v2/skills/suggestions";
const CF_SEARCH_BASE_URL = "https://api.mycareersfuture.gov.sg/v2/search";

interface CFSuggestionsResponse {
  skills?: Array<{ uuid: string; skill?: string }>;
}

interface CFCompany {
  name?: string;
}

export interface CFSearchResultItem {
  uuid?: string;
  title?: string;
  hiringCompany?: CFCompany;
  postedCompany?: CFCompany;
  metadata?: {
    newPostingDate?: string;
  };
}

interface CFSearchResponse {
  results?: CFSearchResultItem[];
  total?: number;
  _links?: {
    next?: {
      href?: string;
    };
  };
}

interface CFJobDetailResponse {
  uuid?: string;
  title?: string;
  description?: string;
  hiringCompany?: CFCompany;
  postedCompany?: CFCompany;
  positionLevels?: Array<{ position?: string }>;
  salary?: {
    minimum?: number;
    maximum?: number;
    type?: {
      salaryType?: string;
    };
  };
  metadata?: {
    createdAt?: string;
  };
}

export function getCompanyName(item: { hiringCompany?: CFCompany; postedCompany?: CFCompany }): string | null {
  if (item.hiringCompany?.name && item.hiringCompany.name.trim()) {
    return item.hiringCompany.name.trim();
  }
  if (item.postedCompany?.name && item.postedCompany.name.trim()) {
    return item.postedCompany.name.trim();
  }
  return null;
}

/**
 * 1. Fetch skill UUIDs from CareersFuture skills suggestions endpoint.
 */
async function fetchSkillSuggestions(jobTitle: string, timeoutMs: number = 30000): Promise<string[]> {
  try {
    console.log(`[CareersFuture] Fetching skill suggestions for query: '${jobTitle}'`);
    const params = new URLSearchParams();
    params.append("jobTitle", jobTitle);

    const res = await fetch(CF_SUGGESTIONS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
      body: params.toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      console.warn(`[CareersFuture] Skill suggestions returned status ${res.status}`);
      return [];
    }

    const data = (await res.json()) as CFSuggestionsResponse;
    const uuids = (data.skills || []).map((s) => s.uuid).filter(Boolean);
    console.log(`[CareersFuture] Retrieved ${uuids.length} skill UUIDs for '${jobTitle}'.`);
    return uuids;
  } catch (err) {
    console.warn("[CareersFuture] Error retrieving skill suggestions:", err);
    return [];
  }
}

/** 2. Every job for a search word, however many pages that is. */
export async function fetchCareersFutureJobs(
  searchQuery: string,
  config: CareersFutureConfig
): Promise<CFSearchResultItem[]> {
  const allItems: CFSearchResultItem[] = [];
  await searchCareersFuture(searchQuery, config, async (page) => {
    allItems.push(...page);
    return true;
  });
  console.log(`[CareersFuture] Completed search for '${searchQuery}'. Total candidate items: ${allItems.length}`);
  return allItems;
}

/**
 * Reads the results page by page (100 jobs each, newest first) and hands each page to `onPage`,
 * which says whether to go on. Returns false when a page couldn't be read. Errors from `onPage`
 * itself are passed on.
 */
export async function searchCareersFuture(
  searchQuery: string,
  config: CareersFutureConfig,
  onPage: (items: CFSearchResultItem[]) => Promise<boolean>,
  maxPages = Infinity
): Promise<boolean> {
  const skillUuids = await fetchSkillSuggestions(searchQuery, config.requestTimeoutSeconds * 1000);

  let currentSearchUrl: string | null = `${CF_SEARCH_BASE_URL}?limit=100&page=0`;
  let totalApiCalls = 0;

  const payload = {
    sessionId: "",
    search: searchQuery,
    categories: config.categories,
    employmentTypes: config.employmentTypes,
    postingCompany: [],
    sortBy: ["new_posting_date"],
    skillUuids,
  };

  while (currentSearchUrl && totalApiCalls < maxPages) {
    totalApiCalls++;
    let data: CFSearchResponse;
    try {
      console.log(`[CareersFuture] API Call ${totalApiCalls}: POST ${currentSearchUrl}`);

      const res = await fetch(currentSearchUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(config.requestTimeoutSeconds * 1000),
      });

      if (!res.ok) {
        console.error(`[CareersFuture] Search returned status ${res.status} on page ${totalApiCalls}`);
        return false;
      }
      data = (await res.json()) as CFSearchResponse;
    } catch (err) {
      console.error("[CareersFuture] Exception during job search pagination:", err);
      return false;
    }

    const pageResults = data.results || [];
    console.log(`[CareersFuture] Page ${totalApiCalls} returned ${pageResults.length} items.`);
    if (totalApiCalls === 1 && typeof data.total === "number") {
      console.log(`[CareersFuture] API reports total potential matching jobs: ${data.total}`);
    }
    if (!(await onPage(pageResults))) break;

    // Check next page link
    const nextHref = data._links?.next?.href;
    currentSearchUrl = nextHref && nextHref.startsWith("http") ? nextHref : null;
  }
  return true;
}

/**
 * 3. Fetch detailed posting for a single CareersFuture job ID.
 */
export async function fetchCareersFutureJobDetails(
  jobId: string,
  timeoutMs: number = 30000,
  /** Called when the job is gone. */
  onGone?: () => void
): Promise<ScrapedJob | null> {
  if (!jobId || !jobId.trim()) return null;

  const apiUrl = `https://api.mycareersfuture.gov.sg/v2/jobs/${jobId.trim()}`;

  try {
    const res = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      if (res.status === 404) {
        console.warn(`[CareersFuture] Job details not found (404) for ID: ${jobId}`);
        onGone?.();
      } else {
        console.error(`[CareersFuture] Job details fetch returned ${res.status} for ID: ${jobId}`);
      }
      return null;
    }

    const jobData = (await res.json()) as CFJobDetailResponse;
    const rawHtml = jobData.description || "";
    const markdown = convertHtmlToMarkdown(rawHtml);

    if (!markdown || !markdown.trim()) {
      console.warn(`[CareersFuture] Empty description after Markdown conversion for ID ${jobId}. Skipping.`);
      return null;
    }

    const finalJobId = jobData.uuid || jobId;
    const descLower = markdown.toLowerCase();
    let workplaceType: "remote" | "hybrid" | "onsite" = "onsite";
    if (descLower.includes("fully remote") || descLower.includes("100% remote") || descLower.includes("work from home")) {
      workplaceType = "remote";
    } else if (descLower.includes("hybrid") || descLower.includes("flexible work")) {
      workplaceType = "hybrid";
    }

    const salaryTypeStr = jobData.salary?.type?.salaryType?.toLowerCase() || "monthly";
    const salaryPeriod = salaryTypeStr.includes("annual") || salaryTypeStr.includes("year")
      ? "year"
      : salaryTypeStr.includes("hour")
        ? "hour"
        : "month";

    return {
      job_id: finalJobId,
      company: getCompanyName(jobData),
      job_title: jobData.title || null,
      location: "Singapore",
      level: jobData.positionLevels?.[0]?.position || "Not applicable",
      provider: "careers_future",
      description: markdown,
      posted_at: jobData.metadata?.createdAt || new Date().toISOString(),
      salary_min: jobData.salary?.minimum ? Number(jobData.salary.minimum) : null,
      salary_max: jobData.salary?.maximum ? Number(jobData.salary.maximum) : null,
      salary_currency: "SGD",
      salary_period: salaryPeriod,
      workplace_type: workplaceType,
      application_url: `https://www.mycareersfuture.gov.sg/job/${finalJobId}`,
    };
  } catch (err) {
    console.error(`[CareersFuture] Error fetching details for job ID ${jobId}:`, err);
    return null;
  }
}

/**
 * Orchestrates scraping, candidate filtering against Supabase cache, and detail fetching.
 */
export async function processCareersFutureQuery(
  searchQuery: string,
  supabase: SupabaseClient | null | undefined,
  config: CareersFutureConfig,
  limit?: number
): Promise<ScrapedJob[]> {
  // 1. Fetch all candidate items
  const candidates = await fetchCareersFutureJobs(searchQuery, config);
  if (candidates.length === 0) {
    console.log(`[CareersFuture] No candidates found for query '${searchQuery}'.`);
    return [];
  }

  // 2. Filter against Supabase cache
  const { existingIds, companyTitleKeys } = await getExistingJobsCache(supabase);

  const newJobIdsToProcess: string[] = [];
  let skippedById = 0;
  let skippedByCombo = 0;

  for (const item of candidates) {
    const uuid = item.uuid ? String(item.uuid).trim() : "";
    if (!uuid) continue;

    if (existingIds.has(uuid)) {
      skippedById++;
      continue;
    }

    const comp = getCompanyName(item);
    const title = item.title;
    if (comp && title) {
      const comboKey = `${comp.trim().toLowerCase()}:::${title.trim().toLowerCase()}`;
      if (companyTitleKeys.has(comboKey)) {
        skippedByCombo++;
        continue;
      }
    }

    newJobIdsToProcess.push(uuid);
  }

  console.log(`[CareersFuture] Found ${candidates.length} candidates. Skipped ${skippedById} existing IDs, ${skippedByCombo} company/title duplicates.`);
  console.log(`[CareersFuture] Identified ${newJobIdsToProcess.length} genuinely new job(s) to fetch details for.`);

  if (newJobIdsToProcess.length === 0) {
    return [];
  }

  const idsToFetch = limit && newJobIdsToProcess.length > limit
    ? newJobIdsToProcess.slice(0, limit)
    : newJobIdsToProcess;

  console.log(`\n--- [CareersFuture] Fetching details for ${idsToFetch.length} new job(s) ---`);
  const detailedJobs: ScrapedJob[] = [];

  for (const id of idsToFetch) {
    const details = await fetchCareersFutureJobDetails(id, config.requestTimeoutSeconds * 1000);
    if (details && details.description) {
      detailedJobs.push(details);
    }
  }

  console.log(`[CareersFuture] Successfully extracted details for ${detailedJobs.length} new job(s).`);
  return detailedJobs;
}

export interface CareersFutureGlobalFunnelOptions {
  queries: string[];
  /** The whole plan: titles are judged against all of it, not only this run's searches. */
  plan?: SearchPlan | null;
  supabase: SupabaseClient | null | undefined;
  config: CareersFutureConfig;
  remainingQuota: number;
  baseResume?: Resume | null;
  dreamJobProfile?: DreamJobProfile | null;
  strictness?: LinkedInRelevanceStrictness;
  useLlmTriage?: boolean;
  hooks?: FunnelHooks;
}

export interface CareersFutureFunnelResult {
  jobs: ScrapedJob[];
  discoveredRaw: number;
  uniqueCandidates: number;
  passedQualityFloor: number;
}

/**
 * Smart Global Funnel for CareersFuture:
 * Collects candidates across all configured queries, deduplicates & triages globally
 * (no rigid per-query 2/2/2/2/2 cap), and fetches full details up to remainingQuota.
 */
export async function runCareersFutureGlobalFunnel(
  options: CareersFutureGlobalFunnelOptions
): Promise<CareersFutureFunnelResult> {
  const {
    queries,
    supabase,
    config,
    remainingQuota,
    baseResume,
    dreamJobProfile,
    strictness = "balanced",
    useLlmTriage = true,
    hooks,
    plan,
  } = options;

  if (queries.length === 0 || remainingQuota <= 0) {
    return { jobs: [], discoveredRaw: 0, uniqueCandidates: 0, passedQualityFloor: 0 };
  }

  const { existingIds, companyTitleKeys, companyTitleToJobId } = await getExistingJobsCache(supabase);
  const batches: QueryCandidateBatch[] = [];

  for (let i = 0; i < queries.length; i++) {
    const query = queries[i];
    console.log(`\n------------------------------------------------------------`);
    console.log(`[CareersFuture] Phase 1 Query (${i + 1}/${queries.length}): "${query}"`);
    console.log(`------------------------------------------------------------`);
    hooks?.onProgress?.({ kind: "searching", query, index: i, total: queries.length });

    const rawItems = await fetchCareersFutureJobs(query, config);
    const candidates: CandidateJob[] = [];

    for (const item of rawItems) {
      const uuid = item.uuid ? String(item.uuid).trim() : "";
      if (!uuid) continue;
      candidates.push({
        job_id: uuid,
        job_title: item.title?.trim() || null,
        company: getCompanyName(item),
        location: "Singapore",
      });
    }

    batches.push({ query, queryIndex: i, candidates });

    if (i < queries.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
  }

  hooks?.onProgress?.({
    kind: "triaging",
    candidates: batches.reduce((sum, b) => sum + b.candidates.length, 0),
  });
  const recorder = hooks?.recorder;
  if (recorder && supabase) {
    await recorder.loadPriorFor(supabase, batches.flatMap((b) => b.candidates.map((c) => c.job_id)));
  }
  const triage = await triageLinkedInCandidates({
    isRememberedSkip: recorder ? (id) => recorder.isRememberedSkip("careers_future", id) : undefined,
    batches,
    queries,
    plan,
    existingIds,
    companyTitleKeys,
    companyTitleToJobId,
    baseResume,
    dreamJobProfile,
    strictness,
    useLlmTriage,
  });
  recordTriage(hooks?.recorder, "careers_future", triage, careersFutureJobUrl);

  console.log(
    `[CareersFuture Funnel] Discovered: ${triage.discoveredRaw} -> ${triage.skippedAlreadyInDb} already in DB -> ${triage.uniqueCandidates} unique unseen -> ${triage.passedQualityFloor} passed "${strictness}" quality floor (LLM triage: ${triage.llmTriageUsed ? "active" : "deterministic fallback"}).`
  );

  const detailedJobs: ScrapedJob[] = [];
  const savedIds = new Set<string>();
  const failedIds = new Set<string>();
  let attempted = 0;
  for (const candidate of triage.winners) {
    if (detailedJobs.length >= remainingQuota) break;
    console.log(
      `[CareersFuture] Fetching [${candidate.job_id}] "${candidate.job_title}" @ ${candidate.company || "Unknown"} (Score: ${candidate.finalScore})`
    );
    hooks?.onProgress?.({
      kind: "fetching",
      index: detailedJobs.length,
      total: Math.min(remainingQuota, triage.winners.length),
      attempted: attempted++,
      candidates: triage.winners.length,
      title: candidate.job_title,
      company: candidate.company,
    });
    const details = await fetchCareersFutureJobDetails(candidate.job_id, config.requestTimeoutSeconds * 1000);
    if (details && details.description) {
      detailedJobs.push(details);
      savedIds.add(candidate.job_id);
      await hooks?.onJob?.(details);
    } else {
      failedIds.add(candidate.job_id);
    }
  }
  recordWinners(
    hooks?.recorder,
    "careers_future",
    triage.winners,
    { saved: savedIds, failed: failedIds, stopped: false },
    careersFutureJobUrl
  );

  console.log(`[CareersFuture] --- Finished Phase 2: Extracted details for ${detailedJobs.length} job(s) ---`);

  return {
    jobs: detailedJobs,
    discoveredRaw: triage.discoveredRaw,
    uniqueCandidates: triage.uniqueCandidates,
    passedQualityFloor: triage.passedQualityFloor,
  };
}
