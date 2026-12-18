import type { ActivityItem } from "@/lib/activity/stepProgress";

/**
 * Live progress of the quick first batch after setup (scripts/first-run.ts).
 * The worker keeps it in automation_runs.metrics.progress; the first-run screen and the
 * dashboard banner read it. Pure, so both the worker and the UI can use it.
 */

export type FirstRunSiteId = "linkedin" | "careers_future" | "ats" | "remote_ok";
export type FirstRunSiteState = "queued" | "searching" | "done" | "failed" | "skipped";

export interface SiteProgress {
  id: FirstRunSiteId;
  label: string;
  state: FirstRunSiteState;
  /** Plain-language line for what the site is doing now, e.g. 'Searching "Data Engineer" (2 of 3)'. */
  detail?: string | null;
  /** New jobs saved from this site. */
  found: number;
  /** Plain-language reason when state is "failed" or "skipped". */
  error?: string | null;
  /** Searches still to run (for the time estimate). */
  searchesLeft: number;
  /** Job pages still to open (for the time estimate). */
  pagesLeft: number;
  /** The site hit a rate limit (adds a retry cushion to the estimate). */
  rateLimited?: boolean;
  /** How many times the site asked us to slow down. */
  rateLimits?: number;
}

export type FirstRunPhase = "searching" | "scoring" | "done";

export interface FirstRunProgress {
  phase: FirstRunPhase;
  /** How many jobs the quick batch aims for. */
  target: number;
  /** New jobs saved so far. */
  saved: number;
  /** Jobs scored so far. */
  scored: number;
  /** Jobs whose scoring failed. */
  scoreFailed: number;
  /** Plain-language reason when scoring stopped (bad key, usage limit, daily limit). */
  scoringError?: string | null;
  /** ISO time the batch is expected to finish, or null when unknown. */
  etaAt: string | null;
  updatedAt: string;
  sites: SiteProgress[];
  /** Every job saved (up to 100), newest first, with its score once scored. */
  items: ActivityItem[];
}

export const FIRST_RUN_SITE_LABELS: Record<FirstRunSiteId, string> = {
  linkedin: "LinkedIn",
  careers_future: "MyCareersFuture",
  ats: "Company job boards",
  remote_ok: "RemoteOK",
};

/** Rough time each step takes per site, in ms. */
export interface SiteTiming {
  searchMs: number;
  pageMs: number;
  /** Extra time once searches are done: sorting the results (one AI call for LinkedIn and CareersFuture). */
  triageMs: number;
}

/** Fast API sites answer in seconds. */
export const FAST_SITE_TIMING: SiteTiming = { searchMs: 5_000, pageMs: 1_500, triageMs: 5_000 };
/** Retry cushion after a rate limit (the scraper waits ~60s before retrying). */
export const RATE_LIMIT_CUSHION_MS = 60_000;

/** LinkedIn timing from its configured waits (seconds). A search can span a couple of result pages. */
export function linkedInTiming(config: {
  searchQueryMinDelay: number;
  searchQueryMaxDelay: number;
  detailFetchMinDelay: number;
  detailFetchMaxDelay: number;
}): SiteTiming {
  const searchWait = ((config.searchQueryMinDelay + config.searchQueryMaxDelay) / 2) * 1000;
  const pageWait = ((config.detailFetchMinDelay + config.detailFetchMaxDelay) / 2) * 1000;
  return { searchMs: searchWait + 8_000, pageMs: pageWait + 2_000, triageMs: 15_000 };
}

function isActive(site: SiteProgress): boolean {
  return site.state === "queued" || site.state === "searching";
}

/** Time a single site still needs. */
export function siteRemainingMs(site: SiteProgress, timing: SiteTiming): number {
  if (!isActive(site)) return 0;
  const triage = site.searchesLeft > 0 ? timing.triageMs : 0;
  const cushion = site.rateLimited ? RATE_LIMIT_CUSHION_MS : 0;
  return site.searchesLeft * timing.searchMs + triage + site.pagesLeft * timing.pageMs + cushion;
}

export interface EstimateInput {
  sites: SiteProgress[];
  timings: Partial<Record<FirstRunSiteId, SiteTiming>>;
  /** Saved jobs not scored yet. */
  unscored: number;
  /** Measured (or assumed) time per score, including the wait between AI calls. */
  msPerScore: number;
  /** Scoring is off or stopped: only scraping counts. */
  scoringOff?: boolean;
}

/**
 * Remaining time for the whole batch. Sites run at the same time and scoring runs alongside
 * them, so it is the later of: the slowest site plus scoring its last job, or all the scoring
 * work still queued or on its way.
 */
export function estimateRemainingMs(input: EstimateInput): number {
  let scrapingMs = 0;
  let jobsOnTheWay = 0;
  for (const site of input.sites) {
    if (!isActive(site)) continue;
    scrapingMs = Math.max(scrapingMs, siteRemainingMs(site, input.timings[site.id] ?? FAST_SITE_TIMING));
    jobsOnTheWay += site.pagesLeft;
  }
  if (input.scoringOff) return scrapingMs;

  const perScore = Math.max(0, input.msPerScore);
  const lastJobDone = scrapingMs + (jobsOnTheWay > 0 ? perScore : 0);
  const allScoringWork = (Math.max(0, input.unscored) + jobsOnTheWay) * perScore;
  return Math.max(lastJobDone, allScoringWork);
}

/** Compact time left for a stat tile: "~3 min", "< 1 min", "Almost done". */
export function formatTimeLeftShort(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "Almost done";
  if (ms < 60_000) return "< 1 min";
  return `~${Math.round(ms / 60_000)} min`;
}

/** Short label for the time left: "~3 min left", "Less than a minute left". */
export function formatTimeLeft(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "Almost done";
  if (ms < 60_000) return "Less than a minute left";
  return `~${Math.round(ms / 60_000)} min left`;
}

/** A funnel event (see scraper FunnelHooks.onProgress), structurally typed to keep this module pure. */
export type SiteEvent =
  | { kind: "searching"; query: string; index: number; total: number }
  | { kind: "triaging"; candidates: number }
  | { kind: "fetching"; index: number; total: number; title?: string | null; company?: string | null }
  | { kind: "rate_limited" };

/** Updates a site's progress from a funnel event, with plain-language detail. */
export function applySiteEvent(site: SiteProgress, e: SiteEvent): void {
  if (e.kind === "searching") {
    site.searchesLeft = e.total - e.index;
    site.detail = `Searching "${e.query}" (${e.index + 1} of ${e.total})`;
  } else if (e.kind === "triaging") {
    site.searchesLeft = 0;
    site.detail = `Picking the best of ${e.candidates} jobs`;
  } else if (e.kind === "fetching") {
    site.searchesLeft = 0;
    site.pagesLeft = Math.max(1, e.total - e.index);
    site.detail = e.title ? `Reading "${e.title}"${e.company ? ` at ${e.company}` : ""}` : "Reading job details";
  } else if (e.kind === "rate_limited") {
    site.rateLimited = true;
    site.rateLimits = (site.rateLimits ?? 0) + 1;
    site.detail = "The site asked us to slow down. Waiting a bit";
  }
}

/** Reads metrics.progress from an automation_runs row, if it looks right. */
export function readFirstRunProgress(metrics: unknown): FirstRunProgress | null {
  if (!metrics || typeof metrics !== "object") return null;
  const progress = (metrics as { progress?: unknown }).progress;
  if (!progress || typeof progress !== "object") return null;
  const p = progress as FirstRunProgress;
  if (!Array.isArray(p.sites)) return null;
  return { ...p, items: Array.isArray(p.items) ? p.items : [] };
}
