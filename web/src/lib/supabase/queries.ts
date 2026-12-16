import {
  Job,
  Resume,
  DashboardStats,
  ResumeThemeConfig,
  ResumeStyleSetting,
  AppSettings,
  CoverLetter,
  CoverLetterTone,
  JobSearchMode,
  ApplyProfileChips,
  HabitState,
  ScreeningVault,
} from "@/types";
import {
  clampDailyApplyGoal,
  getDayBoundsUtc,
  getLocalDateKey,
  rankSprintJobs,
  sanitizeScreeningVault,
} from "@/lib/daily-sprint";
import { reduceGameState } from "@/lib/gamification";
import { countApplications } from "@/lib/applied-status";
import { normalizeLinksList } from "@/lib/resume-sections";
import { normalizeTimezone } from "@/lib/schedule-utils";
import { DEFAULT_THEME_CONFIG } from "@/lib/resume-presets";
import { createSupabaseServerClient, createSupabaseStaticClient } from "@/utils/supabase/server";
import { unstable_cache } from "next/cache";
import { PostgrestError } from "@supabase/supabase-js";

/** Active, unapplied job status values accepted across intake, top matches, and tailored views */
export const ACTIVE_UNAPPLIED_STATUSES = ["new", "tailored", "resume_generated"];

// Helper function to handle Supabase response errors
async function handleResponse({
  data,
  error,
}: {
  data: any[] | null; // Keep 'any' for flexibility or refine if possible
  error: PostgrestError | null;
}): Promise<any> {
  // Keep 'any' or refine return type
  if (error) {
    console.error("Supabase response error:", error);
    throw new Error(error.message); // Or handle error more gracefully
  }
  // Allow returning empty arrays or potentially null for single results handled elsewhere
  // Removed the !data check here as it might be too strict for all cases
  return data;
}

// --- Query Functions ---

export async function getTopScoredJobs(
  page: number = 1, // Default to page 1
  pageSize: number = 10, // Default page size
  provider?: string, // Optional provider filter
  minScore: number = 50, // Default minScore
  maxScore: number = 100, // Default maxScore
  isInterested?: boolean | null, // Optional interest filter (true, false, or null for 'not marked')
  searchQuery?: string, // Optional search query
  sortBy: "total" | "dream" | "ats" = "total", // Ranking strategy: composite match, dream fit first, or ATS fit first
  searchMode?: JobSearchMode,
): Promise<Job[]> {
  const supabase = await createSupabaseServerClient();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let activeMode = searchMode;
  if (!activeMode) {
    const settings = await getAppSettings();
    activeMode = settings?.job_search_mode || "get_hired_fast";
  }
  const isDreamMode = activeMode === "dream_hunter";

  let query = supabase
    .from("jobs")
    .select("*, customized_resumes(id, resume_link), cover_letters(id, updated_at)")
    .eq("is_active", true)
    .in("status", ACTIVE_UNAPPLIED_STATUSES)
    .eq("job_state", "new")
    .not("resume_score", "is", null);

  if (isDreamMode) {
    query = query.gte("dream_score", 60);
  }

  if (minScore !== undefined && maxScore !== undefined && maxScore < 100) {
    query = query.or(
      `and(total_score.gte.${minScore},total_score.lte.${maxScore}),and(total_score.is.null,resume_score.gte.${minScore},resume_score.lte.${maxScore})`
    );
  } else if (minScore !== undefined) {
    query = query.or(
      `total_score.gte.${minScore},and(total_score.is.null,resume_score.gte.${minScore})`
    );
  }

  if (provider) {
    query = query.eq("provider", provider);
  }

  if (isInterested === true) {
    query = query.is("is_interested", true);
  } else if (isInterested === false) {
    query = query.is("is_interested", false);
  } else if (isInterested === null) {
    query = query.is("is_interested", null);
  } else {
    // Default: show null or true
    query = query.or("is_interested.is.null,is_interested.eq.true");
  }

  if (searchQuery) {
    query = query.or(
      `job_title.ilike.%${searchQuery}%,company.ilike.%${searchQuery}%`,
    );
  }

  if (sortBy === "dream") {
    query = query
      .order("dream_score", { ascending: false, nullsFirst: false })
      .order("total_score", { ascending: false, nullsFirst: false })
      .order("resume_score", { ascending: false })
      .order("scraped_at", { ascending: false })
      .order("job_id", { ascending: false });
  } else if (sortBy === "ats") {
    query = query
      .order("resume_score", { ascending: false })
      .order("total_score", { ascending: false, nullsFirst: false })
      .order("scraped_at", { ascending: false })
      .order("job_id", { ascending: false });
  } else {
    // Default: Overall composite match score (50% ATS + 50% Dream)
    query = query
      .order("total_score", { ascending: false, nullsFirst: false })
      .order("resume_score", { ascending: false })
      .order("scraped_at", { ascending: false })
      .order("job_id", { ascending: false });
  }

  query = query.range(from, to);

  const response = await query;
  const data = await handleResponse(response);
  return data ?? [];
}

// New function to get the count of top scored jobs
// Updated to support provider, score, interest, and search filtering
export async function getTopScoredJobsCount(
  provider?: string,
  minScore: number = 50, // Default minScore
  maxScore: number = 100, // Default maxScore
  isInterested?: boolean | null, // Optional interest filter
  searchQuery?: string, // Optional search query
  searchMode?: JobSearchMode,
): Promise<number> {
  const supabase = await createSupabaseServerClient();

  let activeMode = searchMode;
  if (!activeMode) {
    const settings = await getAppSettings();
    activeMode = settings?.job_search_mode || "get_hired_fast";
  }
  const isDreamMode = activeMode === "dream_hunter";

  let query = supabase
    .from("jobs")
    .select("*", { count: "exact", head: true }) // Select count only
    .eq("is_active", true)
    .in("status", ACTIVE_UNAPPLIED_STATUSES)
    .eq("job_state", "new")
    .not("resume_score", "is", null);

  if (isDreamMode) {
    query = query.gte("dream_score", 60);
  }

  if (minScore !== undefined && maxScore !== undefined && maxScore < 100) {
    query = query.or(
      `and(total_score.gte.${minScore},total_score.lte.${maxScore}),and(total_score.is.null,resume_score.gte.${minScore},resume_score.lte.${maxScore})`
    );
  } else if (minScore !== undefined) {
    query = query.or(
      `total_score.gte.${minScore},and(total_score.is.null,resume_score.gte.${minScore})`
    );
  }

  // Add provider filter if specified
  if (provider) {
    query = query.eq("provider", provider);
  }

  // Add interest filter if specified
  if (isInterested === true) {
    query = query.is("is_interested", true);
  } else if (isInterested === false) {
    query = query.is("is_interested", false);
  } else if (isInterested === null) {
    query = query.is("is_interested", null);
  } else {
    query = query.or("is_interested.is.null,is_interested.eq.true");
  }

  // Add search query filter if specified
  if (searchQuery) {
    query = query.or(
      `job_title.ilike.%${searchQuery}%,company.ilike.%${searchQuery}%`,
    );
  }

  const { count, error } = await query;

  if (error) {
    console.error("Supabase count error:", error.message || "Unknown error");
    throw new Error(error.message || "Failed to get job count");
  }

  return count ?? 0; // Return the count or 0 if null
}

export async function getNewJobs(
  page: number = 1,
  pageSize: number = 10,
  provider?: string, // Optional provider filter
  minScore?: number, // Optional minScore filter
  maxScore?: number, // Optional maxScore filter
  isInterested?: boolean | null, // Optional interest filter (true, false, or null for 'not marked')
  searchQuery?: string, // Optional search query
): Promise<Job[]> {
  const supabase = await createSupabaseServerClient();

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("jobs")
    .select("*, customized_resumes(id, resume_link), cover_letters(id, updated_at)")
    .eq("is_active", true)
    .in("status", ACTIVE_UNAPPLIED_STATUSES) // Filter by status
    .eq("job_state", "new");

  // Only apply score filter if explicitly provided by user
  if (minScore !== undefined) {
    query = query.gte("resume_score", minScore);
  }
  if (maxScore !== undefined) {
    query = query.lte("resume_score", maxScore);
  }

  // Add provider filter if specified
  if (provider) {
    query = query.eq("provider", provider);
  }

  // Add interest filter if specified
  if (isInterested === true) {
    query = query.is("is_interested", true);
  } else if (isInterested === false) {
    query = query.is("is_interested", false);
  } else if (isInterested === null) {
    query = query.is("is_interested", null);
  } else {
    // Default behavior from original function: is_interested is null or true
    query = query.or("is_interested.is.null,is_interested.eq.true");
  }

  // Add search query filter if specified
  if (searchQuery) {
    query = query.or(
      `job_title.ilike.%${searchQuery}%,company.ilike.%${searchQuery}%`,
    );
  }

  // Order strictly by newest scraped_at first with deterministic job_id tie-breaker
  query = query
    .order("scraped_at", { ascending: false })
    .order("job_id", { ascending: false })
    .range(from, to);

  const response = await query;
  return handleResponse(response);
}

// Function to get the count of all active jobs with filters
export async function getAllActiveJobsCount(
  provider?: string, // Optional provider filter
  minScore?: number, // Optional minScore filter
  maxScore?: number, // Optional maxScore filter
  isInterested?: boolean | null, // Optional interest filter
  searchQuery?: string, // Optional search query
): Promise<number> {
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("jobs")
    .select("*", { count: "exact", head: true }) // Select count only
    .eq("is_active", true)
    .in("status", ACTIVE_UNAPPLIED_STATUSES)
    .eq("job_state", "new");

  // Only apply score filter if explicitly provided by user
  if (minScore !== undefined) {
    query = query.gte("resume_score", minScore);
  }
  if (maxScore !== undefined) {
    query = query.lte("resume_score", maxScore);
  }

  // Add provider filter if specified
  if (provider) {
    query = query.eq("provider", provider);
  }

  // Add interest filter if specified (default excludes Not Interested to match getNewJobs & tab counts)
  if (isInterested === true) {
    query = query.is("is_interested", true);
  } else if (isInterested === false) {
    query = query.is("is_interested", false);
  } else if (isInterested === null) {
    query = query.is("is_interested", null);
  } else {
    query = query.or("is_interested.is.null,is_interested.eq.true");
  }

  // Add search query filter if specified
  if (searchQuery) {
    query = query.or(
      `job_title.ilike.%${searchQuery}%,company.ilike.%${searchQuery}%`,
    );
  }

  const { count, error } = await query;

  if (error) {
    console.error("Supabase count error (all active jobs):", error);
    throw new Error(error.message); // Or return 0, depending on desired behavior
  }

  return count ?? 0; // Return the count or 0 if null
}

// Function to get jobs with custom resumes generated (Tailored & Ready)
export async function getTailoredJobs(
  page: number = 1,
  pageSize: number = 10,
  provider?: string,
  minScore?: number,
  maxScore?: number,
  isInterested?: boolean | null,
  searchQuery?: string,
): Promise<Job[]> {
  const supabase = await createSupabaseServerClient();

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("jobs")
    .select("*, customized_resumes(id, resume_link), cover_letters(id, updated_at)")
    .eq("is_active", true)
    .in("status", ACTIVE_UNAPPLIED_STATUSES)
    .eq("job_state", "new")
    .not("customized_resume_id", "is", null);

  if (minScore !== undefined) {
    query = query.gte("resume_score", minScore);
  }
  if (maxScore !== undefined) {
    query = query.lte("resume_score", maxScore);
  }
  if (provider) {
    query = query.eq("provider", provider);
  }

  if (isInterested === true) {
    query = query.is("is_interested", true);
  } else if (isInterested === false) {
    query = query.is("is_interested", false);
  } else if (isInterested === null) {
    query = query.is("is_interested", null);
  } else {
    query = query.or("is_interested.is.null,is_interested.eq.true");
  }

  if (searchQuery) {
    query = query.or(
      `job_title.ilike.%${searchQuery}%,company.ilike.%${searchQuery}%`,
    );
  }

  query = query
    .order("resume_score", { ascending: false })
    .order("scraped_at", { ascending: false })
    .order("job_id", { ascending: false })
    .range(from, to);

  const response = await query;
  return handleResponse(response);
}

// Function to get the count of jobs with custom resumes generated
export async function getTailoredJobsCount(
  provider?: string,
  minScore?: number,
  maxScore?: number,
  isInterested?: boolean | null,
  searchQuery?: string,
): Promise<number> {
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .eq("is_active", true)
    .in("status", ACTIVE_UNAPPLIED_STATUSES)
    .eq("job_state", "new")
    .not("customized_resume_id", "is", null);

  if (minScore !== undefined) {
    query = query.gte("resume_score", minScore);
  }
  if (maxScore !== undefined) {
    query = query.lte("resume_score", maxScore);
  }
  if (provider) {
    query = query.eq("provider", provider);
  }

  if (isInterested === true) {
    query = query.is("is_interested", true);
  } else if (isInterested === false) {
    query = query.is("is_interested", false);
  } else if (isInterested === null) {
    query = query.is("is_interested", null);
  } else {
    query = query.or("is_interested.is.null,is_interested.eq.true");
  }

  if (searchQuery) {
    query = query.or(
      `job_title.ilike.%${searchQuery}%,company.ilike.%${searchQuery}%`,
    );
  }

  const { count, error } = await query;

  if (error) {
    console.error("Supabase count error (tailored jobs):", error);
    throw new Error(error.message);
  }

  return count ?? 0;
}

export interface JobsTabCounts {
  newCount: number;
  matchesCount: number;
  tailoredCount: number;
}

// Helper to fetch live counts for all 3 Jobs Hub tabs in parallel
export async function getJobsTabCounts(): Promise<JobsTabCounts> {
  const supabase = await createSupabaseServerClient();
  const settings = await getAppSettings();
  const isDreamMode = settings?.job_search_mode === "dream_hunter";

  let matchesQuery = supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .eq("is_active", true)
    .in("status", ACTIVE_UNAPPLIED_STATUSES)
    .eq("job_state", "new")
    .not("resume_score", "is", null)
    .or("is_interested.is.null,is_interested.eq.true");

  if (isDreamMode) {
    matchesQuery = matchesQuery.gte("dream_score", 60);
  } else {
    matchesQuery = matchesQuery.or("total_score.gte.50,and(total_score.is.null,resume_score.gte.50)");
  }

  const [newRes, matchesRes, tailoredRes] = await Promise.all([
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true)
      .in("status", ACTIVE_UNAPPLIED_STATUSES)
      .eq("job_state", "new")
      .or("is_interested.is.null,is_interested.eq.true"),
    matchesQuery,
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true)
      .in("status", ACTIVE_UNAPPLIED_STATUSES)
      .eq("job_state", "new")
      .not("customized_resume_id", "is", null)
      .or("is_interested.is.null,is_interested.eq.true"),
  ]);

  return {
    newCount: newRes.count ?? 0,
    matchesCount: matchesRes.count ?? 0,
    tailoredCount: tailoredRes.count ?? 0,
  };
}

export async function getAppliedJobs(
  page: number = 1,
  pageSize: number = 10,
  provider?: string,
  searchQuery?: string,
  applicationStatus?: string,
  sortBy?: string, // New: sortBy parameter
  sortOrder?: string, // New: sortOrder parameter (e.g., 'asc' or 'desc')
): Promise<Job[]> {
  const supabase = await createSupabaseServerClient();

  const rpcParams: any = {
    p_page_number: page,
    p_page_size: pageSize,
    p_provider: provider || null,
    p_search_query: searchQuery || null,
    p_application_status: applicationStatus || null,
    p_sort_by: sortBy || null, // New: Pass sortBy to RPC params
    p_sort_order: sortOrder || "desc", // New: Pass sortOrder, default to 'desc'
  };

  const response = await supabase.rpc("get_applied_jobs_sorted", rpcParams);

  const data = await handleResponse(response);
  return data ?? [];
}

// Function to get the count of applied jobs
export async function getAppliedJobsCount(
  provider?: string,
  searchQuery?: string,
  applicationStatus?: string, // Add new applicationStatus parameter
): Promise<number> {
  const supabase = await createSupabaseServerClient();
  // IMPORTANT: Keep in sync with get_applied_jobs_sorted (includes rejected)
  const appliedStatuses = ["applied", "interviewing", "offer", "rejected"];

  let query = supabase
    .from("jobs")
    .select("*", { count: "exact", head: true }) // Select count only
    .eq("is_active", true)
    // .in("status", appliedStatuses) // Filter by relevant statuses - replaced by specific status or all applied
    .eq("job_state", "new");

  // Add application status filter if specified
  if (applicationStatus) {
    query = query.eq("status", applicationStatus);
  } else {
    // If no specific status, filter by all relevant applied statuses
    query = query.in("status", appliedStatuses);
  }

  // Add provider filter if specified
  if (provider) {
    query = query.eq("provider", provider);
  }

  // Add search query filter if specified
  if (searchQuery) {
    query = query.or(
      `job_title.ilike.%${searchQuery}%,company.ilike.%${searchQuery}%`,
    );
  }

  const { count, error } = await query;

  if (error) {
    console.error("Supabase count error (applied jobs):", error);
    throw new Error(error.message); // Or return 0, depending on desired behavior
  }

  return count ?? 0; // Return the count or 0 if null
}

/** Columns the Applied tracker needs (no job description, to keep the list light). */
const APPLIED_TRACKER_COLUMNS =
  "job_id, company, job_title, location, status, provider, application_date, resume_score, total_score, notes, follow_up_at, next_event_at, next_event_label, status_history, customized_resume_id, application_url, scraped_at, is_active, job_state";

/**
 * Every application in the tracker (all stages), newest first. Filtering, counts and
 * "needs action" are worked out in the browser (see lib/applied-status.ts).
 * Falls back to the pre-journey columns if the database update hasn't been applied yet.
 */
export async function getAppliedTrackerJobs(): Promise<{ jobs: Job[]; needsDbUpdate: boolean }> {
  const supabase = await createSupabaseServerClient();
  const statuses = ["applied", "interviewing", "offer", "accepted", "rejected", "withdrawn", "no_response"];
  const run = (columns: string) =>
    supabase
      .from("jobs")
      .select(columns)
      .eq("is_active", true)
      .eq("job_state", "new")
      .in("status", statuses)
      .order("application_date", { ascending: false, nullsFirst: false })
      .limit(1000);

  const full = await run(`${APPLIED_TRACKER_COLUMNS}, application_steps, application_outcome`);
  if (!full.error) return { jobs: (full.data ?? []) as unknown as Job[], needsDbUpdate: false };

  if (full.error.code === "42703") {
    const legacy = await run(APPLIED_TRACKER_COLUMNS);
    if (legacy.error) throw new Error(legacy.error.message);
    return { jobs: (legacy.data ?? []) as unknown as Job[], needsDbUpdate: true };
  }
  throw new Error(full.error.message);
}

export interface AppliedStatusCounts {
  total: number;
  applied: number;
  interviewing: number;
  offer: number;
  rejected: number;
  needsFollowUp: number;
}

/**
 * Counts applied jobs grouped by status, plus how many need follow-up
 * (a due/overdue follow_up_at reminder, or stuck in "applied" for 14+ days).
 */
export async function getAppliedStatusCounts(): Promise<AppliedStatusCounts> {
  const supabase = await createSupabaseServerClient();
  const appliedStatuses = ["applied", "interviewing", "offer", "rejected"];

  const { data, error } = await supabase
    .from("jobs")
    .select("status, application_date, follow_up_at")
    .eq("is_active", true)
    .eq("job_state", "new")
    .in("status", appliedStatuses);

  const counts: AppliedStatusCounts = {
    total: 0,
    applied: 0,
    interviewing: 0,
    offer: 0,
    rejected: 0,
    needsFollowUp: 0,
  };

  if (error) {
    console.error("Supabase error fetching applied status counts:", error.message);
    return counts;
  }

  const now = Date.now();
  const followUpThresholdMs = 14 * 86_400_000;

  for (const row of data ?? []) {
    const status = row.status as string;
    if (!appliedStatuses.includes(status)) continue;
    counts.total++;
    if (status === "applied") counts.applied++;
    else if (status === "interviewing") counts.interviewing++;
    else if (status === "offer") counts.offer++;
    else if (status === "rejected") counts.rejected++;

    const followUpAt = row.follow_up_at ? new Date(row.follow_up_at).getTime() : null;
    const appliedAt = row.application_date ? new Date(row.application_date).getTime() : null;
    const reminderDue = followUpAt !== null && followUpAt <= now;
    const staleApplied = status === "applied" && appliedAt !== null && now - appliedAt >= followUpThresholdMs;
    if (reminderDue || staleApplied) counts.needsFollowUp++;
  }

  return counts;
}

/**
 * Gets the count of applied jobs on a specific date.
 * @param dateThe date string in 'YYYY-MM-DD' format.
 * @returns A promise that resolves to the number of jobs applied on that date.
 */
export async function getAppliedJobsCountByDate(
  localDateString: string,
): Promise<number> {
  // localDateString is "YYYY-MM-DD", e.g., "2025-05-21" from server's local TZ
  const supabase = await createSupabaseServerClient();
  const appliedStatuses = ["applied", "interviewing", "offer"];

  // Create a Date object representing the start of the local day (00:00:00 local time)
  // For "2025-05-21", this will be 2025-05-21T00:00:00 in the server's local timezone.
  const startOfLocalDay = new Date(localDateString);

  // Convert the start of the local day to a UTC ISO string for the query
  const startOfDayUTCForQuery = startOfLocalDay.toISOString();

  // Create a Date object for the end of the local day
  // Start with the beginning of the local day again
  const endOfLocalDay = new Date(localDateString);
  // Advance it by one full day to get the start of the *next* local day
  endOfLocalDay.setDate(startOfLocalDay.getDate() + 1);

  // Convert the start of the next local day to a UTC ISO string for the query boundary
  const startOfNextDayUTCForQuery = endOfLocalDay.toISOString();

  // For debugging:
  // console.log(`Querying for applications on local date: ${localDateString}`);
  // console.log(`UTC Range: >= ${startOfDayUTCForQuery} and < ${startOfNextDayUTCForQuery}`);

  const { count, error } = await supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .eq("is_active", true)
    .in("status", appliedStatuses)
    .eq("job_state", "new") // Retained this filter if it's still relevant
    .gte("application_date", startOfDayUTCForQuery) // Greater than or equal to the start of the local day (in UTC)
    .lt("application_date", startOfNextDayUTCForQuery); // Less than the start of the next local day (in UTC)

  if (error) {
    console.error(
      `Supabase count error (applied jobs on local date ${localDateString}):`,
      error,
    );
    throw new Error(error.message);
  }

  return count ?? 0;
}

export async function getJobById(job_id: string): Promise<Job | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("jobs")
    .select("*, customized_resumes(id, resume_link), cover_letters(id, updated_at)")
    .eq("job_id", job_id)
    .single(); // Use single() if you expect only one or zero results

  if (error && error.code !== "PGRST116") {
    // PGRST116: Row not found, which is okay for single()
    console.error("Supabase response error:", error);
    throw new Error(error.message);
  }
  // The 'data' object will now potentially include a 'customized_resumes' field:
  // e.g., { ..., customized_resume_id: 'xyz', customized_resumes: { resume_link: '...' } }
  // or { ..., customized_resume_id: null, customized_resumes: null }
  return data as Job | null; // Ensure your Job type definition accommodates this structure
}

// New function to update a job by its ID
export async function updateJobById(
  job_id: string,
  updates: Partial<Omit<Job, "job_id">>,
): Promise<Job | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("jobs")
    .update(updates)
    .eq("job_id", job_id)
    .select() // Select the updated row
    .single(); // Expect a single row to be returned

  // The handleResponse function might need adjustment if it's not designed for single object returns
  // or if you want specific error handling for updates.
  // For now, we'll adapt the error handling similar to getJobById.
  if (error) {
    // PGRST116: Row not found, which means the job_id didn't match any record.
    if (error.code === "PGRST116") {
      console.warn(`Job with ID ${job_id} not found for update.`);
      return null;
    }
    console.error("Supabase update error:", error);
    throw new Error(error.message);
  }
  return data as Job | null; // Cast to Job or null
}

/**
 * Retrieves a specific customized resume by its ID.
 * @param resume_id The ID of the customized resume to retrieve.
 * @returns A promise that resolves to the Resume object or null if not found.
 */
export async function getCustomizedResumeById(
  resume_id: string,
): Promise<Resume | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("customized_resumes") // Target the 'customized_resumes' table
    .select("*")
    .eq("id", resume_id) // Assuming 'id' is the primary key column
    .single();

  if (error && error.code !== "PGRST116") {
    // PGRST116: Row not found, which is okay for single()
    console.error("Supabase error fetching customized resume:", error);
    throw new Error(error.message);
  }
  return data as Resume | null;
}

/**
 * Updates specified fields of a customized resume by its ID.
 * @param resume_id The ID of the customized resume to update.
 * @param updates An object containing the fields to update.
 * @returns A promise that resolves to the updated Resume object or null if not found.
 */
export async function updateCustomizedResumeById(
  resume_id: string,
  updates: Partial<Omit<Resume, "id" | "created_at" | "last_updated">>, // Exclude system-managed fields from direct update via this function
): Promise<Resume | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("customized_resumes") // Target the 'customized_resumes' table
    .update(updates)
    .eq("id", resume_id) // Assuming 'id' is the primary key column
    .select()
    .single();

  if (error) {
    if (error.code === "PGRST116") {
      // Row not found
      console.warn(
        `Customized resume with ID ${resume_id} not found for update.`,
      );
      return null;
    }
    console.error("Supabase error updating customized resume:", error);
    throw new Error(error.message);
  }
  return data as Resume | null;
}

/**
 * Retrieves the user profile from the 'base_resume' table.
 * Fetches the latest row as per the backend architecture.
 * @returns A promise that resolves to the Resume object or null if not found.
 */
export async function getUserProfileByEmail(): Promise<Resume | null> {
  const supabase = createSupabaseStaticClient();

  // Fetch the latest base resume from the 'base_resume' table
  // This follows the backend's architecture of keeping a single/latest base resume.
  const { data, error } = await supabase
    .from("base_resume")
    .select("resume_data")
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  if (error) {
    if (error.code === "PGRST116") {
      // PGRST116: Row not found, which is okay
      console.warn("No base resume found in the 'base_resume' table.");
      return null;
    }
    console.error("Supabase error fetching base resume:", error);
    throw new Error(error.message);
  }

  return (data as any)?.resume_data as Resume | null;
}

/**
 * Upserts the base resume data into the 'base_resume' table.
 * If an existing row exists, it updates it; if not, it inserts a new row.
 * Ensures there is only one active base resume.
 */
export async function upsertBaseResume(
  resumeData: Omit<Resume, "id" | "created_at">
): Promise<Resume> {
  const supabase = createSupabaseStaticClient();

  // Find existing row
  const { data: existing } = await supabase
    .from("base_resume")
    .select("id")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    const { data, error } = await supabase
      .from("base_resume")
      .update({ resume_data: resumeData, updated_at: new Date().toISOString() })
      .eq("id", existing.id)
      .select("resume_data")
      .single();

    if (error) {
      console.error("Error updating base resume:", error);
      throw new Error(error.message);
    }
    return (data as any)?.resume_data as Resume;
  } else {
    const { data, error } = await supabase
      .from("base_resume")
      .insert({ resume_data: resumeData })
      .select("resume_data")
      .single();

    if (error) {
      console.error("Error inserting base resume:", error);
      throw new Error(error.message);
    }
    return (data as any)?.resume_data as Resume;
  }
}

/**
 * Updates the base resume data in the 'base_resume' table.
 * Finds the latest row and updates its resume_data JSONB column.
 * @param resumeData The full Resume data object to save.
 * @returns The updated Resume data or null.
 */
export async function updateBaseResume(
  resumeData: Omit<Resume, "id" | "created_at" | "parsed_at" | "last_updated" | "resume_link">,
): Promise<Resume | null> {
  const supabase = createSupabaseStaticClient();

  // First, find the latest base resume row ID
  const { data: existing, error: fetchError } = await supabase
    .from("base_resume")
    .select("id")
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  if (fetchError) {
    if (fetchError.code === "PGRST116") {
      console.warn("No base resume found to update.");
      return null;
    }
    console.error("Error fetching base resume for update:", fetchError);
    throw new Error(fetchError.message);
  }

  // Update the resume_data JSONB column
  const { data, error } = await supabase
    .from("base_resume")
    .update({ resume_data: resumeData })
    .eq("id", existing.id)
    .select("resume_data")
    .single();

  if (error) {
    console.error("Error updating base resume:", error);
    throw new Error(error.message);
  }

  return (data as any)?.resume_data as Resume | null;
}

// --- New Count Functions ---

/**
 * Gets the count of expired jobs.
 * @returns A promise that resolves to the number of expired jobs.
 */
export async function getExpiredJobsCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .eq("job_state", "expired");

  if (error) {
    console.error("Supabase count error (expired jobs):", error);
    throw new Error(error.message);
  }
  return count ?? 0;
}

/**
 * Gets the count of jobs pending to be scored (resume_score is null).
 * @returns A promise that resolves to the number of jobs pending scoring.
 */
export async function getPendingScoreJobsCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .is("resume_score", null)
    .eq("is_active", true) // Assuming we only count active jobs
    .in("status", ACTIVE_UNAPPLIED_STATUSES) // And new jobs that haven't been processed beyond initial scraping
    .eq("job_state", "new");

  if (error) {
    console.error("Supabase count error (pending score jobs):", error);
    throw new Error(error.message);
  }
  return count ?? 0;
}

/**
 * Gets the count of jobs that have already been scored (resume_score is not null).
 * @returns A promise that resolves to the number of scored jobs.
 */
export async function getScoredJobsCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .not("resume_score", "is", null)
    .eq("is_active", true)
    .in("status", ACTIVE_UNAPPLIED_STATUSES)
    .eq("job_state", "new");

  if (error) {
    console.error("Supabase count error (scored jobs):", error);
    throw new Error(error.message);
  }
  return count ?? 0;
}

/**
 * Gets the count of jobs which have a custom resume generated (customized_resume_id is not null).
 * @returns A promise that resolves to the number of jobs with a custom resume.
 */
export async function getCustomResumeJobsCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .not("customized_resume_id", "is", null)
    .eq("is_active", true); // Assuming active jobs

  if (error) {
    console.error("Supabase count error (custom resume jobs):", error);
    throw new Error(error.message);
  }
  return count ?? 0;
}

/**
 * Gets the count of jobs which have no custom resume (customized_resume_id is null).
 * @returns A promise that resolves to the number of jobs without a custom resume.
 */
export async function getNoCustomResumeJobsCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .is("customized_resume_id", null)
    .eq("is_active", true); // Assuming active jobs

  if (error) {
    console.error("Supabase count error (no custom resume jobs):", error);
    throw new Error(error.message);
  }
  return count ?? 0;
}

/**
 * Gets the count of scored jobs based on the original resume.
 * (resume_score is not null AND resume_score_stage is "initial")
 * @returns A promise that resolves to the number of jobs scored with the original resume.
 */
export async function getScoredWithOriginalResumeCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .not("resume_score", "is", null)
    .eq("resume_score_stage", "initial")
    .eq("is_active", true)
    .in("status", ACTIVE_UNAPPLIED_STATUSES)
    .eq("job_state", "new");

  if (error) {
    console.error("Supabase count error (scored with original resume):", error);
    throw new Error(error.message);
  }
  return count ?? 0;
}

/**
 * Gets the count of scored jobs based on a custom resume.
 * (resume_score is not null AND resume_score_stage is "custom")
 * @returns A promise that resolves to the number of jobs scored with a custom resume.
 */
export async function getScoredWithCustomResumeCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .not("resume_score", "is", null)
    .eq("resume_score_stage", "custom")
    .eq("is_active", true)
    .in("status", ACTIVE_UNAPPLIED_STATUSES)
    .eq("job_state", "new");

  if (error) {
    console.error("Supabase count error (scored with custom resume):", error);
    throw new Error(error.message);
  }
  return count ?? 0;
}

/**
 * Gets the count of jobs from LinkedIn.
 * Filters for active, new status, and new job_state jobs by default.
 * @returns A promise that resolves to the number of LinkedIn jobs.
 */
export async function getLinkedInJobsCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .eq("provider", "linkedin")
    .eq("is_active", true) // Consider if these filters are always needed
    .eq("job_state", "new");

  if (error) {
    console.error("Supabase count error (LinkedIn jobs):", error);
    throw new Error(error.message);
  }
  return count ?? 0;
}

/**
 * Gets the count of jobs from Careers Future.
 * Filters for active, new status, and new job_state jobs by default.
 * @returns A promise that resolves to the number of Careers Future jobs.
 */
export async function getCareersFutureJobsCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .eq("provider", "careers_future")
    .eq("is_active", true) // Consider if these filters are always needed
    .eq("job_state", "new");

  if (error) {
    console.error("Supabase count error (Careers Future jobs):", error);
    throw new Error(error.message);
  }
  return count ?? 0;
}


/**
 * Fetches all 13 dashboard counts.
 * Uses the Supabase RPC function 'get_dashboard_stats' if available (1 network round trip ~30ms),
 * or gracefully falls back to parallel count queries via Promise.all.
 */
export async function getDashboardStats(
  localDateString: string
): Promise<DashboardStats> {
  const supabase = createSupabaseStaticClient();

  const startOfLocalDay = new Date(localDateString);
  const startOfDayUTC = startOfLocalDay.toISOString();
  const endOfLocalDay = new Date(localDateString);
  endOfLocalDay.setDate(startOfLocalDay.getDate() + 1);
  const startOfNextDayUTC = endOfLocalDay.toISOString();

  try {
    const { data, error } = await supabase.rpc("get_dashboard_stats", {
      p_today_start: startOfDayUTC,
      p_today_end: startOfNextDayUTC,
    });

    if (!error && data) {
      return data as DashboardStats;
    }
  } catch (err) {
    console.warn("RPC get_dashboard_stats call failed, falling back to parallel count queries:", err);
  }

  // Graceful fallback: parallel queries using static client (no cookies needed)
  const appliedStatuses = ["applied", "interviewing", "offer"];

  const [
    totalNewJobsRes,
    totalAppliedJobsRes,
    totalTopMatchesRes,
    expiredJobsRes,
    pendingScoreJobsRes,
    scoredJobsRes,
    customResumeJobsRes,
    noCustomResumeJobsRes,
    scoredWithOriginalResumeRes,
    scoredWithCustomResumeRes,
    linkedInJobsRes,
    careersFutureJobsRes,
    remoteOkJobsRes,
    atsJobsRes,
    appliedTodayRes,
  ] = await Promise.all([
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true)
      .in("status", ACTIVE_UNAPPLIED_STATUSES)
      .eq("job_state", "new"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true)
      .in("status", appliedStatuses)
      .eq("job_state", "new"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true)
      .in("status", ACTIVE_UNAPPLIED_STATUSES)
      .eq("job_state", "new")
      .not("resume_score", "is", null)
      .or("total_score.gte.50,and(total_score.is.null,resume_score.gte.50)"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("job_state", "expired"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .is("resume_score", null)
      .eq("is_active", true)
      .in("status", ACTIVE_UNAPPLIED_STATUSES)
      .eq("job_state", "new"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .not("resume_score", "is", null)
      .eq("is_active", true)
      .in("status", ACTIVE_UNAPPLIED_STATUSES)
      .eq("job_state", "new"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .not("customized_resume_id", "is", null)
      .eq("is_active", true),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .is("customized_resume_id", null)
      .eq("is_active", true),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .not("resume_score", "is", null)
      .eq("resume_score_stage", "initial")
      .eq("is_active", true)
      .in("status", ACTIVE_UNAPPLIED_STATUSES)
      .eq("job_state", "new"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .not("resume_score", "is", null)
      .eq("resume_score_stage", "custom")
      .eq("is_active", true)
      .in("status", ACTIVE_UNAPPLIED_STATUSES)
      .eq("job_state", "new"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("provider", "linkedin")
      .eq("is_active", true)
      .eq("job_state", "new"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("provider", "careers_future")
      .eq("is_active", true)
      .eq("job_state", "new"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("provider", "remote_ok")
      .eq("is_active", true)
      .eq("job_state", "new"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .in("provider", ["greenhouse", "lever", "ashby"])
      .eq("is_active", true)
      .eq("job_state", "new"),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true)
      .in("status", appliedStatuses)
      .eq("job_state", "new")
      .gte("application_date", startOfDayUTC)
      .lt("application_date", startOfNextDayUTC),
  ]);

  return {
    totalNewJobs: totalNewJobsRes.count ?? 0,
    totalAppliedJobs: totalAppliedJobsRes.count ?? 0,
    totalTopMatches: totalTopMatchesRes.count ?? 0,
    expiredJobsCount: expiredJobsRes.count ?? 0,
    pendingScoreJobsCount: pendingScoreJobsRes.count ?? 0,
    scoredJobsCount: scoredJobsRes.count ?? 0,
    customResumeJobsCount: customResumeJobsRes.count ?? 0,
    noCustomResumeJobsCount: noCustomResumeJobsRes.count ?? 0,
    scoredWithOriginalResumeCount: scoredWithOriginalResumeRes.count ?? 0,
    scoredWithCustomResumeCount: scoredWithCustomResumeRes.count ?? 0,
    linkedInJobsCount: linkedInJobsRes.count ?? 0,
    careersFutureJobsCount: careersFutureJobsRes.count ?? 0,
    remoteOkJobsCount: remoteOkJobsRes.count ?? 0,
    atsJobsCount: atsJobsRes.count ?? 0,
    appliedTodayCount: appliedTodayRes.count ?? 0,
  };
}

/**
 * Cached version of getDashboardStats using Next.js unstable_cache.
 * Automatically serves instant responses from cache.
 * Revalidates in the background after 5 minutes or on-demand via tag 'dashboard-stats'.
 */
export const getCachedDashboardStats = unstable_cache(
  async (localDateString: string) => {
    return await getDashboardStats(localDateString);
  },
  ["dashboard-stats-cache"],
  {
    revalidate: 15, // Background revalidation every 15 seconds
    tags: ["dashboard-stats"],
  }
);

/**
 * Gets the number of applied jobs per day for the last N local days (oldest first).
 * @param days Number of local days to include (including today).
 * @returns Array of { date: 'YYYY-MM-DD', count: number } entries, oldest first.
 */
export async function getAppliedJobsCountsLastNDays(
  days: number,
): Promise<{ date: string; count: number }[]> {
  const supabase = createSupabaseStaticClient();
  const appliedStatuses = ["applied", "interviewing", "offer"];

  // Build local-day boundaries (server local timezone, same pattern as getDashboardStats)
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const startOfWindow = new Date(today);
  startOfWindow.setDate(today.getDate() - (days - 1));
  const startOfWindowUTC = startOfWindow.toISOString();
  const startOfTomorrowUTC = new Date(
    today.getTime() + 24 * 60 * 60 * 1000,
  ).toISOString();

  const { data, error } = await supabase
    .from("jobs")
    .select("application_date")
    .eq("is_active", true)
    .in("status", appliedStatuses)
    .eq("job_state", "new")
    .gte("application_date", startOfWindowUTC)
    .lt("application_date", startOfTomorrowUTC);

  if (error) {
    console.error(
      "Supabase error fetching recent application dates:",
      error.message,
    );
    throw new Error(error.message);
  }

  // Initialize every local day in the window with 0 so the chart has no gaps
  const countsByDate = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const d = new Date(startOfWindow);
    d.setDate(startOfWindow.getDate() + i);
    const key = `${d.getFullYear()}-${(d.getMonth() + 1)
      .toString()
      .padStart(2, "0")}-${d.getDate().toString().padStart(2, "0")}`;
    countsByDate.set(key, 0);
  }

  for (const row of data ?? []) {
    if (!row.application_date) continue;
    // application_date is a UTC timestamp; convert to the server's local date key
    const localDate = new Date(row.application_date);
    const key = `${localDate.getFullYear()}-${(localDate.getMonth() + 1)
      .toString()
      .padStart(2, "0")}-${localDate.getDate().toString().padStart(2, "0")}`;
    if (countsByDate.has(key)) {
      countsByDate.set(key, (countsByDate.get(key) ?? 0) + 1);
    }
  }

  return Array.from(countsByDate.entries()).map(([date, count]) => ({
    date,
    count,
  }));
}

/**
 * Gets the most recent job scrape timestamp (latest scraped_at across all jobs).
 * @returns ISO timestamp string or null when no jobs exist yet.
 */
export async function getLastScrapedAt(): Promise<string | null> {
  const supabase = createSupabaseStaticClient();

  const { data, error } = await supabase
    .from("jobs")
    .select("scraped_at")
    .order("scraped_at", { ascending: false })
    .limit(1);

  if (error) {
    console.error("Supabase error fetching last scraped_at:", error.message);
    throw new Error(error.message);
  }

  return data?.[0]?.scraped_at ?? null;
}

export interface AppliedTodaySummaryItem {
  job_id: string;
  company: string;
  job_title: string;
}

export interface HomeSprintData {
  candidateProfile: ApplyProfileChips;
  hasBaseResume: boolean;
  hasApiKey: boolean;
  dailyApplyGoal: number;
  appliedTodayCount: number;
  appliedTodayJobs: AppliedTodaySummaryItem[];
  habitState: HabitState;
  screeningVault: ScreeningVault;
  sprintJobs: Job[];
  triageJobs: Job[];
  /** Applications that need you now (follow-up due, how did it go, interview today). */
  needsActionCount: number;
  upcomingInterviewsCount: number;
  lastScrapedAt: string | null;
  scheduleTimezone: string;
}

/**
 * Counts applications submitted today in the user's local schedule_timezone.
 */
export async function getAppliedTodaySummary(timezone?: string | null): Promise<{
  count: number;
  jobs: AppliedTodaySummaryItem[];
  todayKey: string;
}> {
  const safeTz = normalizeTimezone(timezone);
  const todayKey = getLocalDateKey(new Date(), safeTz);
  const { startIso, endIso } = getDayBoundsUtc(todayKey, safeTz);
  const supabase = createSupabaseStaticClient();

  const { data, error } = await supabase
    .from("jobs")
    .select("job_id, company, job_title")
    .eq("is_active", true)
    .in("status", ["applied", "interviewing", "offer"])
    .eq("job_state", "new")
    .gte("application_date", startIso)
    .lt("application_date", endIso)
    .order("application_date", { ascending: false });

  if (error) {
    console.warn("Failed to load applied today summary:", error.message);
    return { count: 0, jobs: [], todayKey };
  }

  const jobs = (data ?? []) as AppliedTodaySummaryItem[];
  return { count: jobs.length, jobs, todayKey };
}

/**
 * Loads all data required for the Home (/) Daily Apply Sprint & Quick Triage experience.
 */
export async function getHomeSprintData(): Promise<HomeSprintData> {
  const supabase = createSupabaseStaticClient();
  const appSettings = await getAppSettings().catch(() => null);
  const scheduleTimezone = normalizeTimezone(appSettings?.schedule_timezone);
  const activeMode: JobSearchMode = appSettings?.job_search_mode || "get_hired_fast";
  const now = new Date();
  const nowIso = now.toISOString();
  const sevenDaysIso = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  let poolQuery = supabase
    .from("jobs")
    .select("*, customized_resumes(id, resume_link), cover_letters(id, updated_at)")
    .eq("is_active", true)
    .in("status", ACTIVE_UNAPPLIED_STATUSES)
    .eq("job_state", "new")
    .not("resume_score", "is", null)
    .or("total_score.gte.50,and(total_score.is.null,resume_score.gte.50)")
    .or("is_interested.is.null,is_interested.eq.true")
    .or(`snoozed_until.is.null,snoozed_until.lte.${nowIso}`)
    .order("scraped_at", { ascending: false })
    .limit(200);

  if (activeMode === "dream_hunter") {
    poolQuery = poolQuery.gte("dream_score", 60);
  }

  const [
    baseResume,
    appliedToday,
    poolRes,
    trackerRes,
    interviewsRes,
    lastScrapedAt,
  ] = await Promise.all([
    getUserProfileByEmail().catch(() => null),
    getAppliedTodaySummary(scheduleTimezone).catch(() => ({
      count: 0,
      jobs: [] as AppliedTodaySummaryItem[],
      todayKey: getLocalDateKey(now, scheduleTimezone),
    })),
    poolQuery,
    getAppliedTrackerJobs().catch(() => ({ jobs: [] as Job[], needsDbUpdate: false })),
    supabase
      .from("jobs")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true)
      .in("status", ["applied", "interviewing", "offer"])
      .gte("next_event_at", nowIso)
      .lte("next_event_at", sevenDaysIso),
    getLastScrapedAt().catch(() => null),
  ]);

  const rawPool = ((poolRes.data ?? []) as Job[]).filter(
    (j) => j.is_interested !== false,
  );
  const sprintJobs = rankSprintJobs(rawPool, now);
  const triageJobs = sprintJobs.filter((j) => j.is_interested === null);

  const dailyApplyGoal = clampDailyApplyGoal(appSettings?.daily_apply_goal);
  const { state: habitState } = reduceGameState({
    rawState: appSettings?.habit_state,
    appliedTodayCount: appliedToday.count,
    dailyGoal: dailyApplyGoal,
    todayKey: appliedToday.todayKey,
    event: { type: "sync" },
  });

  const candidateProfile: ApplyProfileChips = {
    name: baseResume?.name || "",
    email: baseResume?.email || "",
    phone: baseResume?.phone || "",
    location: baseResume?.location || "",
    professional_title: baseResume?.professional_title || "",
    links: normalizeLinksList(baseResume?.links),
  };

  return {
    candidateProfile,
    hasBaseResume: Boolean(baseResume),
    hasApiKey: Boolean(appSettings?.llm_api_key),
    dailyApplyGoal,
    appliedTodayCount: appliedToday.count,
    appliedTodayJobs: appliedToday.jobs,
    habitState,
    screeningVault: sanitizeScreeningVault(appSettings?.screening_vault),
    sprintJobs,
    triageJobs,
    needsActionCount: countApplications(trackerRes.jobs, now.getTime()).needsAction,
    upcomingInterviewsCount: interviewsRes.count ?? 0,
    lastScrapedAt,
    scheduleTimezone,
  };
}

// --- Resume Style Settings Queries ---

/**
 * Fetches the active resume style settings from the 'resume_style_settings' table.
 * If not configured or table does not exist, safely returns DEFAULT_THEME_CONFIG.
 */
export async function getActiveResumeStyle(): Promise<ResumeThemeConfig> {
  try {
    const supabase = createSupabaseStaticClient();
    const { data, error } = await supabase
      .from("resume_style_settings")
      .select("*")
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.warn(
        "Could not fetch resume style settings from Supabase, falling back to default:",
        error.message
      );
      return DEFAULT_THEME_CONFIG;
    }

    if (data?.theme_config) {
      return data.theme_config as ResumeThemeConfig;
    }
  } catch (err) {
    console.warn("Error getting active resume style, using default:", err);
  }
  return DEFAULT_THEME_CONFIG;
}

/**
 * Saves a new active resume style configuration to the 'resume_style_settings' table.
 * Automatically deactivates previously active styles.
 */
export async function saveActiveResumeStyle(
  themeConfig: ResumeThemeConfig,
  name?: string
): Promise<ResumeStyleSetting> {
  return saveResumeStyleSetting(themeConfig, name, true);
}

/**
 * Updates an existing resume style persona by ID (optionally activating it).
 */
export async function updateResumeStyleById(
  id: string,
  themeConfig: ResumeThemeConfig,
  name?: string,
  makeActive?: boolean
): Promise<ResumeStyleSetting> {
  const supabase = createSupabaseStaticClient();

  if (makeActive) {
    try {
      await supabase
        .from("resume_style_settings")
        .update({ is_active: false })
        .eq("is_active", true);
    } catch (err) {
      console.warn("Warning deactivating previous style settings:", err);
    }
  }

  const updatePayload: any = {
    theme_config: themeConfig,
    preset: themeConfig.preset || "custom",
    updated_at: new Date().toISOString(),
  };
  if (name) {
    updatePayload.name = name;
  }
  if (typeof makeActive === "boolean") {
    updatePayload.is_active = makeActive;
  }

  const { data, error } = await supabase
    .from("resume_style_settings")
    .update(updatePayload)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    console.error("Failed to update resume style setting:", error);
    throw new Error(`Failed to update resume style setting: ${error.message}`);
  }

  return data as ResumeStyleSetting;
}

/**
 * Saves a new resume style configuration, optionally activating it.
 */
export async function saveResumeStyleSetting(
  themeConfig: ResumeThemeConfig,
  name?: string,
  makeActive: boolean = false
): Promise<ResumeStyleSetting> {
  const supabase = createSupabaseStaticClient();

  if (makeActive) {
    try {
      await supabase
        .from("resume_style_settings")
        .update({ is_active: false })
        .eq("is_active", true);
    } catch (err) {
      console.warn("Warning deactivating previous style settings:", err);
    }
  }

  // Insert the setting
  const { data, error } = await supabase
    .from("resume_style_settings")
    .insert({
      name: name || themeConfig.preset || "Custom Style",
      preset: themeConfig.preset || "custom",
      is_active: makeActive,
      theme_config: themeConfig,
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) {
    console.error("Failed to save resume style setting:", error);
    throw new Error(`Failed to save resume style setting: ${error.message}`);
  }

  return data as ResumeStyleSetting;
}

/**
 * Retrieves all saved resume style settings / presets from Supabase.
 */
export async function getAllResumeStyles(): Promise<ResumeStyleSetting[]> {
  try {
    const supabase = createSupabaseStaticClient();
    const { data, error } = await supabase
      .from("resume_style_settings")
      .select("*")
      .order("updated_at", { ascending: false });

    if (error) {
      console.warn("Could not fetch resume styles from Supabase:", error.message);
      return [];
    }

    return (data || []) as ResumeStyleSetting[];
  } catch (err) {
    console.warn("Error fetching all resume styles:", err);
    return [];
  }
}

/**
 * Activates a specific saved resume style setting by ID.
 */
export async function activateResumeStyleById(id: string): Promise<ResumeStyleSetting> {
  const supabase = createSupabaseStaticClient();

  // Deactivate all first
  await supabase
    .from("resume_style_settings")
    .update({ is_active: false })
    .neq("id", id);

  // Activate the selected one
  const { data, error } = await supabase
    .from("resume_style_settings")
    .update({ is_active: true, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    console.error("Failed to activate resume style setting:", error);
    throw new Error(`Failed to activate resume style setting: ${error.message}`);
  }

  return data as ResumeStyleSetting;
}

/**
 * Deletes a custom saved resume style preset by ID.
 */
export async function deleteResumeStyleById(id: string): Promise<boolean> {
  const supabase = createSupabaseStaticClient();
  const { error } = await supabase
    .from("resume_style_settings")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("Failed to delete resume style setting:", error);
    throw new Error(`Failed to delete resume style setting: ${error.message}`);
  }

  return true;
}

// --- App Settings Queries ---

/**
 * Fetches the active application settings from the 'app_settings' table.
 */
export async function getAppSettings(): Promise<AppSettings | null> {
  try {
    const supabase = createSupabaseStaticClient();
    const { data, error } = await supabase
      .from("app_settings")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(1)
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return null;
      }
      if (!error.message?.includes("fetch failed")) {
        console.warn("Could not fetch app_settings from Supabase:", error.message);
      }
      return null;
    }

    return data as AppSettings;
  } catch (err: any) {
    if (!err.message?.includes("fetch failed")) {
      console.warn("Exception fetching app_settings:", err.message);
    }
    return null;
  }
}

/**
 * Updates or creates the active application settings in the 'app_settings' table.
 */
export async function updateAppSettings(settings: Partial<AppSettings>): Promise<AppSettings> {
  const supabase = createSupabaseStaticClient();
  const current = await getAppSettings();

  const targetId = current?.id || "00000000-0000-0000-0000-000000000001";
  const payload = {
    ...settings,
    id: targetId,
    updated_at: new Date().toISOString(),
  };

  const result = await supabase
    .from("app_settings")
    .upsert(payload, { onConflict: "id" })
    .select()
    .single();

  if (result.error) {
    if (!result.error.message?.includes("fetch failed")) {
      console.error("Failed to update app_settings:", result.error);
    }
    throw new Error(`Failed to update app_settings: ${result.error.message}`);
  }

  return result.data as AppSettings;
}

// --- Cover Letter Queries ---

/**
 * Retrieves the cover letter for a given job_id.
 */
export async function getCoverLetterByJobId(
  job_id: string,
): Promise<CoverLetter | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("cover_letters")
    .select("*")
    .eq("job_id", job_id)
    .maybeSingle();

  if (error) {
    console.error("Error fetching cover letter:", error);
    throw new Error(error.message);
  }
  return data as CoverLetter | null;
}

/**
 * Inserts or updates a cover letter for a job_id.
 */
export async function upsertCoverLetter(
  job_id: string,
  content: string,
  tone: CoverLetterTone = "confident_professional",
): Promise<CoverLetter> {
  const supabase = await createSupabaseServerClient();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("cover_letters")
    .upsert(
      {
        job_id,
        content,
        tone,
        updated_at: now,
      },
      { onConflict: "job_id" },
    )
    .select()
    .single();

  if (error) {
    console.error("Error upserting cover letter:", error);
    throw new Error(error.message);
  }
  return data as CoverLetter;
}

/**
 * Deletes a cover letter for a given job_id.
 */
export async function deleteCoverLetterByJobId(
  job_id: string,
): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("cover_letters")
    .delete()
    .eq("job_id", job_id);

  if (error) {
    console.error("Error deleting cover letter:", error);
    throw new Error(error.message);
  }
  return true;
}
