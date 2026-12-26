import { SupabaseClient } from "@supabase/supabase-js";
import { ScrapedJob, LinkedInConfig, CareersFutureConfig } from "./types";
import { Resume } from "@/types";
import { resolveGeoLocation } from "../setup/geoLocations";
import { careersFutureEmploymentTypes, JOB_TYPE_CODES, WORK_MODE_CODES } from "../plan/from-settings";
import { loadRunPlan, type RunPlan } from "../plan/run-plan";
import type { SearchPlan } from "../plan/types";

export interface LoadedScraperSettings {
  scrapingSources: string[];
  /** The approved plan, or the old settings turned into one (planVersion is then null). */
  plan: SearchPlan | null;
  planVersion: number | null;
  linkedinConfig: LinkedInConfig;
  careersFutureConfig: CareersFutureConfig;
}

// Module-level cache for in-memory deduplication across multiple queries in a single execution
let cachedExistingIds: Set<string> | null = null;
let cachedCompanyTitleKeys: Set<string> | null = null;
let cachedCompanyTitleToJobId: Map<string, string> | null = null;

export const DEFAULT_LINKEDIN_CONFIG: LinkedInConfig = {
  requestTimeoutSeconds: 30,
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
};

export const DEFAULT_CAREERS_FUTURE_CONFIG: CareersFutureConfig = {
  categories: [],
  employmentTypes: [],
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
    plan: null,
    planVersion: null,
    linkedinConfig: { ...DEFAULT_LINKEDIN_CONFIG },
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
    const { plan, version } = runPlan;
    const approved = version !== null;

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
      plan,
      planVersion: version,
      linkedinConfig: {
        ...DEFAULT_LINKEDIN_CONFIG,
        location: resolvedGeo.name,
        geoId: effectiveGeoId,
        // Nothing chosen means no filter.
        jobType: plan.jobTypes.map((t) => JOB_TYPE_CODES[t]).join(","),
        jobPostingDate: data.linkedin_job_posting_date || DEFAULT_LINKEDIN_CONFIG.jobPostingDate,
        f_WT: (place?.workModes ?? []).map((m) => WORK_MODE_CODES[m]).join(","),
        sortBy: data.linkedin_sort_by === "recent" ? "recent" : "relevance",
      },
      careersFutureConfig: {
        ...DEFAULT_CAREERS_FUTURE_CONFIG,
        // The plan's search words decide the kind of work. The saved category can't be changed in
        // the app and starts as "Information Technology", which would hide every other occupation.
        categories: approved ? [] : data.careers_future_search_categories || [],
        employmentTypes: approved
          ? careersFutureEmploymentTypes(plan.jobTypes)
          : data.careers_future_search_employment_types || [],
      },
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
 * Loads the candidate's parsed master resume from `base_resume` for sorting and checking jobs.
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
