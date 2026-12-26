import type { ActivityItem } from "@/lib/activity/stepProgress";

/**
 * Live progress of the quick first batch after setup (scripts/visit.ts --first-run).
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
  /** What the site gave, in one line, once it is done. */
  summary?: string | null;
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
  /** While cooling down after a rate limit: when the wait ends (ISO). */
  cooldownUntil?: string | null;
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
  /** Jobs compared with the plan. Only searches since the job queue have it. */
  checked?: number;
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

/** Compact time left for a stat tile: "~3 min", "< 1 min", "A bit longer" (past the estimate). */
export function formatTimeLeftShort(ms: number): string {
  // Past the estimate while still running: say so instead of promising "almost done".
  if (!Number.isFinite(ms) || ms <= 0) return "A bit longer";
  if (ms < 60_000) return "< 1 min";
  return `~${Math.round(ms / 60_000)} min`;
}

/** Short label for the time left: "~3 min left", "Less than a minute left", "Taking a bit longer". */
export function formatTimeLeft(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "Taking a bit longer";
  if (ms < 60_000) return "Less than a minute left";
  return `~${Math.round(ms / 60_000)} min left`;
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
