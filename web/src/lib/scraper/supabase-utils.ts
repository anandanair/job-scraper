import { SupabaseClient } from "@supabase/supabase-js";
import { ScrapedJob, LinkedInConfig, CareersFutureConfig } from "./types";
import { DreamJobProfile, Resume } from "@/types";
import { resolveGeoLocation } from "../setup/geoLocations";
import { careersFutureEmploymentTypes, JOB_TYPE_CODES, WORK_MODE_CODES } from "../plan/from-settings";
import { lookbackFor, pickTerms } from "../plan/rotation";
import { loadRunPlan, type RunPlan } from "../plan/run-plan";
import { loadTermRuns } from "../plan/term-runs";
import { planTerms, planToProfile } from "../plan/to-profile";
import type { SearchPlan } from "../plan/types";

export interface LoadedScraperSettings {
  scrapingSources: string[];
  maxJobsPerSearch: Record<string, number>;
  /** The approved plan, or the old settings turned into one (planVersion is then null). */
  plan: SearchPlan | null;
  planVersion: number | null;
  /** Every search word of the plan. Sites that read whole feeds match against all of them. */
  allTerms: string[];
  /** This run's LinkedIn searches; the plan's words take turns. */
  linkedinQueries: string[];
  /** LinkedIn's posted-within filter for each search (lowercase), reaching back to its last run. */
  linkedinLookbacks: Record<string, string>;
  linkedinConfig: LinkedInConfig;
  /** This run's MyCareersFuture searches. */
  careersFutureQueries: string[];
  careersFutureConfig: CareersFutureConfig;
  dreamJobProfile?: DreamJobProfile | null;
  targetAtsCompanies?: string[];
  hasLlmApiKey?: boolean;
}

// Module-level cache for in-memory deduplication across multiple queries in a single execution
let cachedExistingIds: Set<string> | null = null;
let cachedCompanyTitleKeys: Set<string> | null = null;
let cachedCompanyTitleToJobId: Map<string, string> | null = null;

export const SAFE_MAX_SCRAPE_PER_SOURCE = 30;

export const DEFAULT_LINKEDIN_CONFIG: LinkedInConfig = {
  maxStart: 25,
  requestTimeoutSeconds: 30,
  maxRetries: 3,
  retryDelaySeconds: 60,
  detailFetchMinDelay: 12.0,
  detailFetchMaxDelay: 22.0,
  searchQueryMinDelay: 15.0,
  searchQueryMaxDelay: 30.0,
  location: "Singapore",
  geoId: 102454443,
  jobType: "F",
  jobPostingDate: "r86400",
  f_WT: "1,2,3",
  sortBy: "relevance",
  relevanceStrictness: "balanced",
};

export const DEFAULT_CAREERS_FUTURE_CONFIG: CareersFutureConfig = {
  categories: [],
  employmentTypes: [],
  maxRetries: 3,
  requestTimeoutSeconds: 30,
};

/**
 * What this run searches for and how: the approved search plan, plus the limits and site options
 * kept in `app_settings`. Without an approved plan the old settings are turned into one on the
 * fly (whether a run may go ahead without approval is up to lib/plan/gate.ts).
 * Falls back to default configurations if Supabase is unconfigured or empty; throws when the
 * plan can't be read, so a run never searches for the wrong things.
 */
export async function loadScraperSettings(
  supabase?: SupabaseClient | null
): Promise<LoadedScraperSettings> {
  const defaults: LoadedScraperSettings = {
    scrapingSources: ["linkedin"],
    maxJobsPerSearch: {
      linkedin: 5,
      careers_future: 5,
      daily_scrape_linkedin: 15,
      daily_scrape_careers_future: 15,
      daily_scrape_remote_ok: 10,
      daily_scrape_ats: 10,
    },
    plan: null,
    planVersion: null,
    allTerms: [],
    linkedinQueries: [],
    linkedinLookbacks: {},
    linkedinConfig: { ...DEFAULT_LINKEDIN_CONFIG },
    careersFutureQueries: [],
    careersFutureConfig: { ...DEFAULT_CAREERS_FUTURE_CONFIG },
  };

  if (!supabase) {
    console.warn("⚠️ No Supabase client provided. Using default in-memory scraper settings.");
    return defaults;
  }

  let data;
  try {
    const { data: row, error } = await supabase
      .from("app_settings")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !row) {
      console.warn("⚠️ Could not load remote app_settings (falling back to defaults):", error?.message || "Empty table");
    }
    data = row;
  } catch (err) {
    console.warn("⚠️ Error fetching app_settings from Supabase:", err);
  }
  const runPlan: RunPlan = await loadRunPlan(supabase, data);
  if (!data) return defaults;

  try {
    const rawMaxJobs = data.max_jobs_per_search || defaults.maxJobsPerSearch;
    const { plan, version } = runPlan;
    const approved = version !== null;
    const [linkedinRuns, cfRuns] = await Promise.all([
      loadTermRuns(supabase, "linkedin"),
      loadTermRuns(supabase, "careers_future"),
    ]);
    const lQueries = pickTerms(plan, linkedinRuns ?? new Map());
    const cfQueries = pickTerms(plan, cfRuns ?? new Map());
    const jobPostingDate = data.linkedin_job_posting_date || DEFAULT_LINKEDIN_CONFIG.jobPostingDate;
    const now = Date.now();
    const linkedinLookbacks = linkedinRuns
      ? Object.fromEntries(
          lQueries.map((q) => [q.toLowerCase(), lookbackFor(jobPostingDate, linkedinRuns.get(q.toLowerCase()), now)])
        )
      : {};

    const dailyScrapeLinkedin = Math.min(
      SAFE_MAX_SCRAPE_PER_SOURCE,
      typeof rawMaxJobs.daily_scrape_linkedin === "number"
        ? rawMaxJobs.daily_scrape_linkedin
        : (typeof rawMaxJobs.linkedin === "number" ? Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, rawMaxJobs.linkedin) : 15)
    );

    const dailyScrapeCf = Math.min(
      SAFE_MAX_SCRAPE_PER_SOURCE,
      typeof rawMaxJobs.daily_scrape_careers_future === "number"
        ? rawMaxJobs.daily_scrape_careers_future
        : (typeof rawMaxJobs.careers_future === "number" ? Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, rawMaxJobs.careers_future) : 15)
    );

    const dailyScrapeRemoteOk = Math.min(
      SAFE_MAX_SCRAPE_PER_SOURCE,
      typeof rawMaxJobs.daily_scrape_remote_ok === "number"
        ? rawMaxJobs.daily_scrape_remote_ok
        : 10
    );

    const dailyScrapeAts = Math.min(
      SAFE_MAX_SCRAPE_PER_SOURCE,
      typeof rawMaxJobs.daily_scrape_ats === "number"
        ? rawMaxJobs.daily_scrape_ats
        : 10
    );

    const linkedinPerQuery = Math.max(1, Math.floor(dailyScrapeLinkedin / Math.max(1, lQueries.length)));
    const cfPerQuery = Math.max(1, Math.floor(dailyScrapeCf / Math.max(1, cfQueries.length)));

    const maxJobs: Record<string, number> = {
      ...rawMaxJobs,
      daily_scrape_linkedin: dailyScrapeLinkedin,
      daily_scrape_careers_future: dailyScrapeCf,
      daily_scrape_remote_ok: dailyScrapeRemoteOk,
      daily_scrape_ats: dailyScrapeAts,
      linkedin: Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, linkedinPerQuery),
      careers_future: Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, cfPerQuery),
    };

    const place = plan.locations[0];
    const resolvedGeo = resolveGeoLocation(place?.name, place?.geoId);
    const isSingapore = resolvedGeo.name.toLowerCase().includes("singapore");
    // MyCareersFuture only has Singapore jobs.
    const sources = plan.sources
      .filter((s) => s.enabled && (isSingapore || s.id !== "careers_future"))
      .map((s) => s.id as string);

    const effectiveGeoId = resolvedGeo.geoId
      ? (Number(resolvedGeo.geoId) || resolvedGeo.geoId)
      : "";

    return {
      scrapingSources: sources,
      maxJobsPerSearch: maxJobs,
      plan,
      planVersion: version,
      allTerms: planTerms(plan),
      linkedinQueries: lQueries,
      linkedinLookbacks,
      linkedinConfig: {
        ...DEFAULT_LINKEDIN_CONFIG,
        location: resolvedGeo.name,
        geoId: effectiveGeoId,
        // Nothing chosen means no filter.
        jobType: plan.jobTypes.map((t) => JOB_TYPE_CODES[t]).join(","),
        jobPostingDate,
        f_WT: (place?.workModes ?? []).map((m) => WORK_MODE_CODES[m]).join(","),
        sortBy: data.linkedin_sort_by === "recent" ? "recent" : "relevance",
        relevanceStrictness:
          data.linkedin_relevance_strictness === "strict" || data.linkedin_relevance_strictness === "broad"
            ? data.linkedin_relevance_strictness
            : "balanced",
      },
      careersFutureQueries: cfQueries,
      careersFutureConfig: {
        ...DEFAULT_CAREERS_FUTURE_CONFIG,
        // The plan's search words decide the kind of work. The saved category can't be changed in
        // the app and starts as "Information Technology", which would hide every other occupation.
        categories: approved ? [] : data.careers_future_search_categories || [],
        employmentTypes: approved
          ? careersFutureEmploymentTypes(plan.jobTypes)
          : data.careers_future_search_employment_types || [],
      },
      dreamJobProfile: planToProfile(plan),
      targetAtsCompanies: plan.companies,
      hasLlmApiKey: Boolean(typeof data.llm_api_key === "string" && data.llm_api_key.trim().length > 0),
    };
  } catch (err) {
    console.warn("⚠️ Error fetching app_settings from Supabase:", err);
    return defaults;
  }
}

export interface ExistingJobsCache {
  existingIds: Set<string>;
  companyTitleKeys: Set<string>;
  /** company:::title key → the stored job's id, so a duplicate can point at the job it matched. */
  companyTitleToJobId?: Map<string, string>;
}

export function makeCompanyTitleKey(company: string, title: string): string {
  return `${company.trim().toLowerCase()}:::${title.trim().toLowerCase()}`;
}

/**
 * The id of the stored job this listing duplicates (same id, or same company + title), or null.
 * A company + title match whose id isn't known returns the listing's own id.
 */
export function findDuplicateJobId(
  jobId: string,
  company: string | null | undefined,
  title: string | null | undefined,
  cache?: Partial<ExistingJobsCache> | null
): string | null {
  if (!cache) return null;
  const id = String(jobId);
  if (cache.existingIds?.has(id)) return id;
  if (company && title) {
    const key = makeCompanyTitleKey(company, title);
    if (cache.companyTitleKeys?.has(key)) return cache.companyTitleToJobId?.get(key) ?? id;
  }
  return null;
}

export function isDuplicateJob(
  jobId: string,
  company: string | null | undefined,
  title: string | null | undefined,
  cache?: Partial<ExistingJobsCache> | null
): boolean {
  return findDuplicateJobId(jobId, company, title, cache) !== null;
}

/**
 * Fetches all existing job IDs and company-title pairs from the Supabase `jobs` table.
 * Caches results in memory so subsequent query runs don't re-query Supabase.
 */
export async function getExistingJobsCache(
  supabase?: SupabaseClient | null,
  batchSize: number = 1000,
  forceRefresh: boolean = false
): Promise<ExistingJobsCache> {
  if (!forceRefresh && cachedExistingIds !== null && cachedCompanyTitleKeys !== null && cachedCompanyTitleToJobId !== null) {
    return {
      existingIds: cachedExistingIds,
      companyTitleKeys: cachedCompanyTitleKeys,
      companyTitleToJobId: cachedCompanyTitleToJobId,
    };
  }

  const existingIds = new Set<string>();
  const companyTitleKeys = new Set<string>();
  const companyTitleToJobId = new Map<string, string>();

  if (!supabase) {
    cachedExistingIds = existingIds;
    cachedCompanyTitleKeys = companyTitleKeys;
    cachedCompanyTitleToJobId = companyTitleToJobId;
    return { existingIds, companyTitleKeys, companyTitleToJobId };
  }

  try {
    let offset = 0;
    while (true) {
      const { data, error } = await supabase
        .from("jobs")
        .select("job_id, company, job_title")
        .range(offset, offset + batchSize - 1);

      if (error) {
        console.warn("⚠️ Could not query existing jobs from Supabase:", error.message);
        break;
      }

      if (!data || data.length === 0) {
        break;
      }

      for (const item of data) {
        if (item.job_id) {
          existingIds.add(String(item.job_id));
        }
        if (item.company && item.job_title) {
          const key = makeCompanyTitleKey(item.company, item.job_title);
          companyTitleKeys.add(key);
          if (item.job_id && !companyTitleToJobId.has(key)) companyTitleToJobId.set(key, String(item.job_id));
        }
      }

      if (data.length < batchSize) {
        break;
      }
      offset += batchSize;
    }

    console.log(`✓ Fetched ${existingIds.size} existing job IDs and ${companyTitleKeys.size} company-title pairs from Supabase.`);
    cachedExistingIds = existingIds;
    cachedCompanyTitleKeys = companyTitleKeys;
    cachedCompanyTitleToJobId = companyTitleToJobId;
  } catch (err) {
    console.warn("⚠️ Error while checking existing jobs in Supabase:", err);
  }

  return { existingIds, companyTitleKeys, companyTitleToJobId };
}

/**
 * Counts jobs from the given providers scraped since UTC midnight today (the per-site daily cap
 * window). Returns 0 when the count can't be read, so callers fall back to the full cap.
 */
export async function countScrapedToday(
  supabase: SupabaseClient | null | undefined,
  providers: string[]
): Promise<number> {
  if (!supabase) return 0;
  try {
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const { count, error } = await supabase
      .from("jobs")
      .select("job_id", { count: "exact", head: true })
      .in("provider", providers)
      .gte("scraped_at", todayStart.toISOString());
    return !error && typeof count === "number" ? count : 0;
  } catch {
    return 0;
  }
}

/** A found job as a row of the `jobs` table. */
export function jobRow(j: ScrapedJob, foundAt: Date) {
  const at = foundAt.toISOString();
  return {
    job_id: String(j.job_id),
    company: j.company,
    job_title: j.job_title,
    level: j.level,
    location: j.location,
    description: j.description,
    provider: j.provider,
    posted_at: j.posted_at || null,
    salary_min: j.salary_min ?? null,
    salary_max: j.salary_max ?? null,
    salary_currency: j.salary_currency ?? null,
    salary_period: j.salary_period ?? null,
    workplace_type: j.workplace_type ?? null,
    application_url: j.application_url ?? null,
    scraped_at: at,
    last_checked: at,
  };
}

/**
 * Saves a list of scraped jobs into the Supabase `jobs` table using upsert.
 */
export async function saveJobsToSupabase(
  supabase: SupabaseClient | null | undefined,
  jobs: ScrapedJob[]
): Promise<number> {
  if (!jobs || jobs.length === 0) {
    return 0;
  }

  const seenJobIds = new Set<string>();
  const validJobs = jobs.filter((j) => {
    const id = j.job_id?.trim();
    if (!id || seenJobIds.has(id)) return false;
    seenJobIds.add(id);
    return true;
  });
  if (validJobs.length === 0) {
    return 0;
  }

  if (!supabase) {
    console.log(`[Dry-Run/Unconfigured] Would have saved ${validJobs.length} jobs to Supabase.`);
    return validJobs.length;
  }

  try {
    const baseMs = Date.now();
    // Preserve batch priority order with distinct 1ms timestamps so pagination stays deterministic
    const payload = validJobs.map((j, idx) => jobRow(j, new Date(baseMs - idx)));

    // ignoreDuplicates prevents re-scraped existing rows from overwriting their original scraped_at timestamp
    const { data, error } = await supabase
      .from("jobs")
      .upsert(payload, { onConflict: "job_id", ignoreDuplicates: true })
      .select("job_id");

    if (error) {
      console.error("✗ Error saving jobs to Supabase:", error.message);
      return 0;
    }

    const savedCount = Array.isArray(data) ? data.length : validJobs.length;
    const skippedCount = validJobs.length - savedCount;
    console.log(
      skippedCount > 0
        ? `✓ Inserted ${savedCount} new job(s) to Supabase (${skippedCount} existing duplicate(s) preserved).`
        : `✓ Successfully inserted ${savedCount} new job(s) to Supabase.`
    );

    // Update in-memory deduplication cache
    if (cachedExistingIds && cachedCompanyTitleKeys) {
      for (const j of validJobs) {
        cachedExistingIds.add(String(j.job_id));
        if (j.company && j.job_title) {
          cachedCompanyTitleKeys.add(makeCompanyTitleKey(j.company, j.job_title));
        }
      }
    }

    return savedCount;
  } catch (err) {
    console.error("✗ Exception occurred while upserting jobs to Supabase:", err);
    return 0;
  }
}

/**
 * Loads the candidate's parsed master resume from `base_resume` for scraper Phase 1 triage.
 * Returns null cleanly if unconfigured or not yet parsed.
 */
export async function loadBaseResumeForScraper(
  supabase?: SupabaseClient | null
): Promise<Resume | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("base_resume")
      .select("resume_data")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data?.resume_data) return null;
    return data.resume_data as Resume;
  } catch {
    return null;
  }
}
