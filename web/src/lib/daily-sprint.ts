import { normalizeTimezone, zonedDateToUtc } from "@/lib/schedule-utils";
import type {
  AtsEffortInfo,
  Job,
  ScreeningSnippet,
  ScreeningVault,
} from "@/types";

export const DEFAULT_DAILY_APPLY_GOAL = 3;
export const MIN_DAILY_APPLY_GOAL = 1;
export const MAX_DAILY_APPLY_GOAL = 20;
export const SNOOZE_DEFAULT_DAYS = 5;

/**
 * Clamps the daily application commitment target to a safe integer in [1, 20].
 */
export function clampDailyApplyGoal(value: unknown): number {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseInt(value, 10)
        : NaN;
  if (!Number.isFinite(parsed)) return DEFAULT_DAILY_APPLY_GOAL;
  const rounded = Math.round(parsed);
  return Math.max(MIN_DAILY_APPLY_GOAL, Math.min(MAX_DAILY_APPLY_GOAL, rounded));
}

/**
 * Returns the YYYY-MM-DD local calendar date string for a Date in the given IANA timezone.
 */
export function getLocalDateKey(date: Date, timezone?: string | null): string {
  const safeTz = normalizeTimezone(timezone);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Shifts a YYYY-MM-DD calendar key by deltaDays using UTC calendar arithmetic (DST-safe).
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns whole calendar day difference (toKey - fromKey) using UTC calendar arithmetic (DST-safe).
 */
export function diffDateKeys(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split("-").map((n) => Number.parseInt(n, 10));
  const [ty, tm, td] = toKey.split("-").map((n) => Number.parseInt(n, 10));
  if (![fy, fm, fd, ty, tm, td].every((v) => Number.isFinite(v))) return 0;
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86400000);
}

/**
 * Computes an ISO-8601 week key (e.g. "2026-W51") from a YYYY-MM-DD date key.
 */
export function getIsoWeekKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

/**
 * Returns exact UTC [startIso, endIso) bounds for a local calendar YYYY-MM-DD in timezone.
 */
export function getDayBoundsUtc(
  dateKey: string,
  timezone?: string | null,
): { startIso: string; endIso: string } {
  const safeTz = normalizeTimezone(timezone);
  const [y, m, d] = dateKey.split("-").map((n) => Number.parseInt(n, 10));
  const nextKey = shiftDateKey(dateKey, 1);
  const [ny, nm, nd] = nextKey.split("-").map((n) => Number.parseInt(n, 10));

  const start = zonedDateToUtc(y, m, d, 0, 0, safeTz);
  const end = zonedDateToUtc(ny, nm, nd, 0, 0, safeTz);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

/**
 * Classifies likely application form effort from a job's URL and provider.
 */
export function classifyAtsEffort(
  applicationUrl?: string | null,
  provider?: string | null,
): AtsEffortInfo {
  const rawUrl = (applicationUrl || "").trim().toLowerCase();
  let hostname = "";
  if (rawUrl) {
    try {
      hostname = new URL(rawUrl).hostname.toLowerCase();
    } catch {
      hostname = rawUrl;
    }
  }

  if (
    hostname.includes("greenhouse.io") ||
    hostname.includes("lever.co") ||
    hostname.includes("ashbyhq.com")
  ) {
    return {
      tier: "fast",
      label: "Fast ATS (~2 min)",
      badge: "⚡ Fast Form",
    };
  }

  if (
    hostname.includes("myworkdayjobs.com") ||
    hostname.includes("taleo.net") ||
    hostname.includes("icims.com") ||
    hostname.includes("successfactors") ||
    hostname.includes("brassring.com")
  ) {
    return {
      tier: "long",
      label: "Long Form (~8 min)",
      badge: "🐢 Long Form",
    };
  }

  if (
    provider === "linkedin" &&
    (!rawUrl || hostname.includes("linkedin.com"))
  ) {
    return {
      tier: "fast",
      label: "LinkedIn Apply",
      badge: "⚡ Quick Apply",
    };
  }

  return {
    tier: "standard",
    label: "External Form",
    badge: "External Form",
  };
}

/** Kept while sorting, or already has a resume made for it: next step is applying. */
export function isReadyToApply(job: Pick<Job, "is_interested" | "customized_resume_id">): boolean {
  return job.is_interested === true || (job.is_interested !== false && Boolean(job.customized_resume_id));
}

function getEffectiveMatchScore(job: Job): number {
  return job.total_score ?? job.resume_score ?? 0;
}

function getAgeHours(iso?: string | null, nowMs: number = Date.now()): number {
  if (!iso) return Infinity;
  const parsed = new Date(iso).getTime();
  if (!Number.isFinite(parsed)) return Infinity;
  return Math.max(0, (nowMs - parsed) / (1000 * 60 * 60));
}

export function isJobSnoozed(job: Job, now: Date = new Date()): boolean {
  if (!job.snoozed_until) return false;
  const untilMs = new Date(job.snoozed_until).getTime();
  return Number.isFinite(untilMs) && untilMs > now.getTime();
}

/**
 * Computes dynamic priority score for the Daily Apply Sprint feed.
 */
export function computeSprintPriorityScore(
  job: Job,
  now: Date = new Date(),
): number {
  const nowMs = now.getTime();
  let priority = getEffectiveMatchScore(job) * 0.6;

  if (job.is_interested === true) priority += 25;
  if (job.customized_resume_id) priority += 18;

  const scrapedAgeHours = getAgeHours(job.scraped_at, nowMs);
  if (scrapedAgeHours <= 24) {
    priority += 20;
  } else if (scrapedAgeHours <= 72) {
    priority += 10;
  }

  const effort = classifyAtsEffort(job.application_url, job.provider);
  if (effort.tier === "fast") priority += 10;
  else if (effort.tier === "long") priority -= 5;

  const surfacedAgeHours = getAgeHours(job.last_surfaced_at, nowMs);
  if (surfacedAgeHours < 18) {
    priority -= 22;
  }

  return priority;
}

/**
 * Ranks unapplied qualifying jobs for the Daily Apply Sprint deck,
 * rotating snoozed/recently-skipped cards and diversifying the opening 3 slots.
 */
export function rankSprintJobs(jobs: Job[], now: Date = new Date()): Job[] {
  const eligible = jobs.filter(
    (job) => job.is_interested !== false && !isJobSnoozed(job, now),
  );

  const scored = eligible
    .map((job) => ({
      job,
      priority: computeSprintPriorityScore(job, now),
    }))
    .sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return getEffectiveMatchScore(b.job) - getEffectiveMatchScore(a.job);
    })
    .map((item) => item.job);

  if (scored.length <= 3) return scored;

  // Diversify top 3 slots:
  // Slot 1: Quick tailored win (customized + fast form if available, else top priority)
  // Slot 2: Fresh drop (<48h) if available
  // Slot 3: High Dream/Interested pick if available
  const picked: Job[] = [];
  const usedIds = new Set<string>();

  const pickFirst = (predicate: (job: Job) => boolean) => {
    const match = scored.find((j) => !usedIds.has(j.job_id) && predicate(j));
    if (match) {
      picked.push(match);
      usedIds.add(match.job_id);
    }
  };

  pickFirst(
    (j) =>
      Boolean(j.customized_resume_id) &&
      classifyAtsEffort(j.application_url, j.provider).tier === "fast",
  );
  pickFirst((j) => getAgeHours(j.scraped_at, now.getTime()) <= 48);
  pickFirst(
    (j) =>
      j.is_interested === true || (j.dream_score !== null && (j.dream_score ?? 0) >= 75),
  );

  for (const job of scored) {
    if (!usedIds.has(job.job_id)) {
      picked.push(job);
      usedIds.add(job.job_id);
    }
  }

  return picked;
}

/**
 * Sanitizes a user-provided filename into a clean ASCII PDF download filename.
 */
export function sanitizePdfFilename(raw: string): string {
  const cleaned = raw
    .replace(/\.pdf$/i, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 90);
  return `${cleaned || "resume"}.pdf`;
}

/**
 * Builds a clean, predictable PDF filename for 1-click downloads (e.g. Anand_Nair_Stripe_Engineer.pdf).
 */
export function buildResumePdfFilename(
  candidateName?: string | null,
  company?: string | null,
  jobTitle?: string | null,
): string {
  const parts = [candidateName, company, jobTitle]
    .map((p) => (p || "").trim())
    .filter(Boolean);
  if (parts.length === 0) return "resume.pdf";
  return sanitizePdfFilename(parts.join("_"));
}

/**
 * Normalizes screening_vault payload before saving to app_settings.
 */
export function sanitizeScreeningVault(raw: unknown): ScreeningVault {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const cleanStr = (v: unknown) =>
    typeof v === "string" ? v.trim().slice(0, 400) : "";

  const snippets: ScreeningSnippet[] = Array.isArray(obj.custom_snippets)
    ? obj.custom_snippets
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item && typeof item === "object" && !Array.isArray(item)),
        )
        .map((item, idx) => ({
          id:
            typeof item.id === "string" && item.id.trim()
              ? item.id.trim().slice(0, 64)
              : `snippet_${idx + 1}`,
          label: cleanStr(item.label).slice(0, 80),
          value: typeof item.value === "string" ? item.value.trim().slice(0, 1200) : "",
        }))
        .filter((s) => s.label && s.value)
        .slice(0, 15)
    : [];

  return {
    ...(cleanStr(obj.work_authorization)
      ? { work_authorization: cleanStr(obj.work_authorization) }
      : {}),
    ...(cleanStr(obj.sponsorship_required)
      ? { sponsorship_required: cleanStr(obj.sponsorship_required) }
      : {}),
    ...(cleanStr(obj.notice_period)
      ? { notice_period: cleanStr(obj.notice_period) }
      : {}),
    ...(cleanStr(obj.salary_expectation)
      ? { salary_expectation: cleanStr(obj.salary_expectation) }
      : {}),
    ...(cleanStr(obj.relocation_preference)
      ? { relocation_preference: cleanStr(obj.relocation_preference) }
      : {}),
    ...(cleanStr(obj.years_of_experience)
      ? { years_of_experience: cleanStr(obj.years_of_experience) }
      : {}),
    // Legacy: custom saved answers moved to the answer_library table (migration 20261218_01).
    ...(snippets.length ? { custom_snippets: snippets } : {}),
  };
}
