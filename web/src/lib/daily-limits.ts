/**
 * How many resumes are tailored per day.
 *
 * The limit is a daily total wherever Shortlisted runs: each worker run checks what
 * was already done today (in the schedule time zone) and only does the rest.
 * `jobs_to_*_per_run` stay in app_settings for older GitHub forks that haven't
 * synced yet; current workers ignore them.
 */
import { normalizeTimezone } from "@/lib/schedule-utils";

export const DEFAULT_DAILY_RESUMES = 4;

/** GitHub ran tailoring every 4 hours; older workers still read a per-run batch. */
export const LEGACY_RUNS_PER_DAY = 6;

interface DailyLimitSettings {
  max_jobs_per_search?: { daily_resumes?: unknown } | null;
  jobs_to_customize_per_run?: number | null;
}

function positiveInt(value: unknown): number | null {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Resumes a day from settings: the saved daily number, else legacy per-run × 6, else the default. */
export function dailyResumes(settings: DailyLimitSettings | null | undefined): number {
  const legacy = positiveInt(settings?.jobs_to_customize_per_run);
  return positiveInt(settings?.max_jobs_per_search?.daily_resumes) ?? (legacy ? legacy * LEGACY_RUNS_PER_DAY : DEFAULT_DAILY_RESUMES);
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

/** How many more items a run may do today. */
export function remainingToday(dailyLimit: number, doneToday: number): number {
  return Math.max(0, Math.floor(dailyLimit) - Math.max(0, Math.floor(doneToday)));
}
