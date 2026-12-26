import type { Job } from "@/types";
import { getJobList, getJobListCount, type JobListFilters, type JobListName, type JobListSort } from "@/lib/supabase/queries";

export type { JobListFilters, JobListSort };
export type JobListTab = JobListName;

/** The job lists, in the order the Jobs page shows them. */
export const JOB_LIST_TABS: JobListTab[] = ["tailored", "matches", "maybe"];
const SORTS: JobListSort[] = ["total", "newest", "dream", "ats"];

export const JOB_LIST_PAGE_SIZE = 20;

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function read(params: Params, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const v = params[key];
  return Array.isArray(v) ? v[0] : v;
}

/** Filters from the URL (same params the filter menu and search box write). */
export function parseJobListFilters(params: Params): JobListFilters & { sort: JobListSort } {
  const provider = read(params, "provider");
  const interest = read(params, "interest");
  const min = read(params, "minScore");
  const max = read(params, "maxScore");
  const sort = read(params, "sort") as JobListSort;
  return {
    provider: provider && provider !== "all" ? provider : undefined,
    minScore: min ? parseInt(min, 10) || undefined : undefined,
    maxScore: max ? parseInt(max, 10) || undefined : undefined,
    interest: interest === "true" ? true : interest === "false" ? false : interest === "null" ? null : undefined,
    query: read(params, "query") || undefined,
    sort: SORTS.includes(sort) ? sort : "total",
  };
}

/** The Matches tab with the filters of an old address. */
export function matchesHref(params: Record<string, string | string[] | undefined>): string {
  const qs = new URLSearchParams();
  for (const key of Object.keys(params)) {
    const value = read(params, key);
    if (value && key !== "page") qs.set(key, value);
  }
  return `/jobs/matches${qs.size > 0 ? `?${qs}` : ""}`;
}

/** Jobs from a position on. The list loses jobs as you apply or pass, so it asks by position, not by page. */
export async function fetchJobList(
  tab: JobListTab,
  offset: number,
  filters: JobListFilters,
  limit = JOB_LIST_PAGE_SIZE,
): Promise<{ jobs: Job[]; total: number }> {
  const [jobs, total] = await Promise.all([getJobList(tab, filters, offset, limit), getJobListCount(tab, filters)]);
  return { jobs, total };
}
