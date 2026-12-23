import type { LinkedInRelevanceStrictness, LinkedInSortBy } from "@/types";
import type { SkipReason } from "@/lib/sightings/codes";
import type { SightingRecorder } from "@/lib/sightings/recorder";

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

/** Live progress from a scraper funnel (used by the first-run screen). */
export type SourceProgressEvent =
  | { kind: "searching"; query: string; index: number; total: number }
  | { kind: "triaging"; candidates: number }
  | {
      kind: "fetching";
      /** Jobs fetched successfully so far. */
      index: number;
      /** Jobs wanted from this site. */
      total: number;
      /** Job pages tried so far (failed ones included). */
      attempted?: number;
      /** Candidate job pages available to try. */
      candidates?: number;
      title?: string | null;
      company?: string | null;
    }
  | { kind: "rate_limited" }
  /** The site asked us to slow down; we're waiting `seconds` before retrying (wait number `attempt` for this request). */
  | { kind: "cooling_down"; seconds: number; attempt: number }
  /** The site pushed back (or can't be reached safely), so this source stops for now. */
  | { kind: "blocked"; reason: SourceBlockReason; until: string | null; message: string };

export type SourceBlockReason = "throttled" | "blocked" | "login_wall" | "no_impersonation";

/** Optional callbacks a caller can pass to a funnel to follow it live. */
export interface FunnelHooks {
  /** Called for each job as soon as its details are fetched (before the funnel returns). */
  onJob?: (job: ScrapedJob) => Promise<void> | void;
  onProgress?: (event: SourceProgressEvent) => void;
  /** Records what the funnel decided about every listing (job_sightings). */
  recorder?: SightingRecorder;
}

export interface CandidateJob {
  job_id: string;
  job_title?: string | null;
  company?: string | null;
  location?: string | null;
  /** When the job was posted (ISO), from the search card's <time datetime>. */
  posted_at?: string | null;
}

export interface MergedCandidate extends CandidateJob {
  matchedQueries: string[];
  bestQueryIndex: number;
  bestSearchRank: number;
}

export interface TriagedCandidate extends MergedCandidate {
  deterministicScore: number;
  llmScore?: number;
  finalScore: number;
  passed: boolean;
  reason: string;
  /** Skip code when not passed (see lib/sightings/codes.ts). */
  reasonCode?: SkipReason;
  hardRejected?: boolean;
}

/** A search result that matched a job already stored, once per search that found it. */
export interface KnownCandidate extends CandidateJob {
  query: string;
  matchedJobId: string;
}

export interface TriageRejectionSample {
  job_id: string;
  job_title: string | null;
  company: string | null;
  reason: string;
  score: number;
}

export interface LinkedInFunnelMetrics {
  queries_executed: number;
  strictness: LinkedInRelevanceStrictness;
  sort_by: LinkedInSortBy;
  discovered_raw: number;
  unique_candidates: number;
  skipped_already_in_db: number;
  hard_rejected: number;
  llm_triage_used: boolean;
  passed_quality_floor: number;
  rejected_below_floor: number;
  details_fetched: number;
  jobs_saved: number;
  daily_cap: number;
  remaining_quota: number;
  per_query_yield: Record<string, { raw: number; selected: number }>;
  sample_rejections: TriageRejectionSample[];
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

export interface LinkedInFunnelResult {
  jobs: ScrapedJob[];
  metrics: LinkedInFunnelMetrics;
  blocked?: LinkedInBlockInfo;
  /**
   * Searches that finished. Missing when LinkedIn stopped the run: jobs they found weren't all
   * read, so the same searches should come up again.
   */
  searchedTerms?: string[];
}

export interface ScraperOptions {
  source?: "all" | "linkedin" | "careers_future" | "ats" | "remote_ok";
  query?: string;
  limit?: number;
  dryRun?: boolean;
}

export interface LinkedInConfig {
  maxStart: number;
  requestTimeoutSeconds: number;
  /**
   * No longer used for LinkedIn: the first rate limit or block now stops LinkedIn for the run
   * and pauses it across runs (see cooldowns.ts). Kept so saved settings still load.
   */
  maxRetries: number;
  /** No longer used for LinkedIn (see maxRetries). */
  retryDelaySeconds: number;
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
  relevanceStrictness?: LinkedInRelevanceStrictness;
}

export interface CareersFutureConfig {
  categories: string[];
  employmentTypes: string[];
  maxRetries: number;
  requestTimeoutSeconds: number;
}
