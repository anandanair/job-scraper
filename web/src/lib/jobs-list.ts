import type { Job } from "@/types";
import {
  getAllActiveJobsCount,
  getNewJobs,
  getTailoredJobs,
  getTailoredJobsCount,
  getTopScoredJobs,
  getTopScoredJobsCount,
} from "@/lib/supabase/queries";

/** The three job lists, in the order the Jobs page shows them. */
export type JobListTab = "tailored" | "top-matches" | "new";
export const JOB_LIST_TABS: JobListTab[] = ["tailored", "top-matches", "new"];
export type JobListSort = "total" | "dream" | "ats";

export const JOB_LIST_PAGE_SIZE = 20;

export interface JobListFilters {
  provider?: string;
  minScore?: number;
  maxScore?: number;
  interest?: boolean | null;
  query?: string;
  sort: JobListSort;
}

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function read(params: Params, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const v = params[key];
  return Array.isArray(v) ? v[0] : v;
}

/** Filters from the URL (same params the filter menu and search box write). */
export function parseJobListFilters(params: Params): JobListFilters {
  const provider = read(params, "provider");
  const interest = read(params, "interest");
  const min = read(params, "minScore");
  const max = read(params, "maxScore");
  const sort = read(params, "sort");
  return {
    provider: provider && provider !== "all" ? provider : undefined,
    minScore: min ? parseInt(min, 10) : undefined,
    maxScore: max ? parseInt(max, 10) : undefined,
    interest: interest === "true" ? true : interest === "false" ? false : interest === "null" ? null : undefined,
    query: read(params, "query") || undefined,
    sort: sort === "dream" || sort === "ats" ? sort : "total",
  };
}

/** One batch of a list (1-based page) plus whether more exist. */
export async function fetchJobList(
  tab: JobListTab,
  page: number,
  filters: JobListFilters,
  pageSize = JOB_LIST_PAGE_SIZE,
): Promise<{ jobs: Job[]; total: number }> {
  const { provider, minScore, maxScore, interest, query, sort } = filters;
  if (tab === "top-matches") {
    const [jobs, total] = await Promise.all([
      getTopScoredJobs(page, pageSize, provider, minScore, maxScore, interest, query, sort),
      getTopScoredJobsCount(provider, minScore, maxScore, interest, query),
    ]);
    return { jobs, total };
  }
  if (tab === "tailored") {
    const [jobs, total] = await Promise.all([
      getTailoredJobs(page, pageSize, provider, minScore, maxScore, interest, query),
      getTailoredJobsCount(provider, minScore, maxScore, interest, query),
    ]);
    return { jobs, total };
  }
  const [jobs, total] = await Promise.all([
    getNewJobs(page, pageSize, provider, minScore, maxScore, interest, query),
    getAllActiveJobsCount(provider, minScore, maxScore, interest, query),
  ]);
  return { jobs, total };
}

/**
 * Jobs starting at a given position. The list removes jobs as you apply or pass,
 * so "load more" asks by position (offset) rather than page number to avoid gaps.
 */
export async function fetchJobListFrom(
  tab: JobListTab,
  offset: number,
  filters: JobListFilters,
  limit = JOB_LIST_PAGE_SIZE,
): Promise<{ jobs: Job[]; total: number }> {
  const page = Math.floor(offset / limit) + 1;
  const skip = offset % limit;
  const first = await fetchJobList(tab, page, filters, limit);
  if (skip === 0) return first;
  const second = await fetchJobList(tab, page + 1, filters, limit);
  return { jobs: [...first.jobs, ...second.jobs].slice(skip, skip + limit), total: second.total };
}
