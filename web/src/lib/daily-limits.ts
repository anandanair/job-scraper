/**
 * Daily AI work limits (jobs scored / resumes tailored per day).
 *
 * The limit is a daily total wherever Shortlisted runs: each worker run checks what
 * was already done today (in the schedule time zone) and only does the rest.
 * `jobs_to_*_per_run` stay in app_settings for older GitHub forks that haven't
 * synced yet; current workers ignore them.
 */
import { normalizeTimezone } from "@/lib/schedule-utils";

export const DEFAULT_DAILY_JOBS = 20;
export const DEFAULT_DAILY_RESUMES = 4;

/** GitHub runs scoring/tailoring every 4 hours; older workers still read a per-run batch. */
export const LEGACY_RUNS_PER_DAY = 6;

interface DailyLimitSettings {
  max_jobs_per_search?: { daily_jobs?: unknown; daily_resumes?: unknown } | null;
  jobs_to_score_per_run?: number | null;
  jobs_to_customize_per_run?: number | null;
}

function positiveInt(value: unknown): number | null {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Daily limits from settings: saved daily numbers, else legacy per-run × 6, else defaults. */
export function resolveDailyLimits(settings: DailyLimitSettings | null | undefined): {
  jobs: number;
  resumes: number;
} {
  const saved = settings?.max_jobs_per_search || {};
  const legacyJobs = positiveInt(settings?.jobs_to_score_per_run);
  const legacyResumes = positiveInt(settings?.jobs_to_customize_per_run);
  return {
    jobs: positiveInt(saved.daily_jobs) ?? (legacyJobs ? legacyJobs * LEGACY_RUNS_PER_DAY : DEFAULT_DAILY_JOBS),
    resumes:
      positiveInt(saved.daily_resumes) ??
      (legacyResumes ? legacyResumes * LEGACY_RUNS_PER_DAY : DEFAULT_DAILY_RESUMES),
  };
}

/** Per-run batch written for older workers (daily ÷ 6, at least 1). */
export function legacyPerRunBatch(daily: number): number {
  return Math.max(1, Math.ceil(daily / LEGACY_RUNS_PER_DAY));
}

/** The date and time on the wall in `timezone`, and how far that is from UTC. */
function wallClock(timeZone: string, at: number): { midnight: number; offset: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const midnight = Date.UTC(get("year"), get("month") - 1, get("day"));
  const wall = midnight + ((get("hour") * 60 + get("minute")) * 60 + get("second")) * 1000;
  return { midnight, offset: wall - Math.floor(at / 1000) * 1000 };
}

/** UTC ISO time of the most recent local midnight in `timezone`. */
export function startOfTodayIso(timezone: string | null | undefined, now: Date = new Date()): string {
  const tz = normalizeTimezone(timezone || "UTC");
  const { midnight, offset } = wallClock(tz, now.getTime());
  // The clocks may have changed since midnight, so the offset at midnight is the one that counts.
  return new Date(midnight - wallClock(tz, midnight - offset).offset).toISOString();
}

/** Skipped jobs a day may spot-check: a quarter of the scoring limit, so new jobs keep the rest. */
export function spotCheckLimit(dailyJobs: number): number {
  return Math.max(1, Math.floor(dailyJobs / 4));
}

/** How many more items a run may do today. */
export function remainingToday(dailyLimit: number, doneToday: number): number {
  return Math.max(0, Math.floor(dailyLimit) - Math.max(0, Math.floor(doneToday)));
}
