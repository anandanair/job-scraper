import type { LinkedInSortBy } from "@/types";

export interface ScrapedJob {
  job_id: string;
  company: string | null;
  job_title: string | null;
  level: string | null;
  location: string | null;
  description: string | null;
  provider: "linkedin" | "careers_future" | "greenhouse" | "lever" | "ashby" | "remote_ok" | "imported" | string;
  posted_at?: string | null;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  salary_period?: string | null;
  workplace_type?: "remote" | "hybrid" | "onsite" | null;
  application_url?: string | null;
}

/** What a site told us while we use it. */
export type SourceProgressEvent =
  | { kind: "rate_limited" }
  /** The site asked us to slow down; we're waiting `seconds` before retrying (wait number `attempt` for this request). */
  | { kind: "cooling_down"; seconds: number; attempt: number }
  /** The site pushed back (or can't be reached safely), so this source stops for now. */
  | { kind: "blocked"; reason: SourceBlockReason; until: string | null; message: string };

export type SourceBlockReason = "throttled" | "blocked" | "login_wall" | "no_impersonation";

export interface CandidateJob {
  job_id: string;
  job_title?: string | null;
  company?: string | null;
  location?: string | null;
  /** When the job was posted (ISO), from the search card's <time datetime>. */
  posted_at?: string | null;
}

/** Why LinkedIn stopped early this run (rate limit, block, paused from an earlier run...). */
export interface LinkedInBlockInfo {
  reason: SourceBlockReason;
  /** When LinkedIn may be tried again (ISO), or null when it depends on a fix (no_impersonation). */
  until: string | null;
  /** Plain-language explanation for the run log and the first-run screen. */
  message: string;
  /** True when no LinkedIn request was sent because an earlier pause was still in force. */
  pausedBefore: boolean;
}

export interface LinkedInConfig {
  requestTimeoutSeconds: number;
  detailFetchMinDelay: number;
  detailFetchMaxDelay: number;
  searchQueryMinDelay: number;
  searchQueryMaxDelay: number;
  location: string;
  geoId: string | number;
  jobType: string;
  jobPostingDate: string;
  f_WT: string;
  sortBy?: LinkedInSortBy;
}

export interface CareersFutureConfig {
  categories: string[];
  employmentTypes: string[];
  requestTimeoutSeconds: number;
}
