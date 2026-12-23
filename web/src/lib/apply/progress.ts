/**
 * Applications started but not finished, remembered on this device only (localStorage). The phone
 * Apply screen writes them; Home shows them under "Continue".
 */
import type { Job } from "@/types";

const KEY = "shortlisted-apply-progress";
const CHANGED = "shortlisted:apply-progress-changed";
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 20;
/** A resume not back after this long isn't coming (it normally takes a minute or two). */
export const TAILORING_TIMEOUT_MS = 5 * 60 * 1000;

export interface ApplyProgressEntry {
  jobId: string;
  title: string;
  company: string;
  /** Details and answers already copied into the form. */
  copied: string[];
  openedForm: boolean;
  /** The person chose to send their base resume instead of one made for this job. */
  useBaseResume: boolean;
  /** When "Make resume for this" was tapped, while waiting for it. */
  tailoringSince: number | null;
  updatedAt: number;
}

export type ApplyProgressPatch = Partial<Omit<ApplyProgressEntry, "jobId" | "title" | "company" | "updatedAt">>;

/** Reads the saved list: newest first, without old, broken or surplus entries. */
export function parseApplyProgress(raw: string | null, now: number): ApplyProgressEntry[] {
  let list: unknown;
  try {
    list = JSON.parse(raw || "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter((e): e is ApplyProgressEntry => Boolean(e) && typeof e.jobId === "string" && typeof e.updatedAt === "number")
    .filter((e) => now - e.updatedAt < MAX_AGE_MS)
    .map((e) => ({
      jobId: e.jobId,
      title: String(e.title ?? ""),
      company: String(e.company ?? ""),
      copied: Array.isArray(e.copied) ? e.copied.filter((c) => typeof c === "string") : [],
      openedForm: Boolean(e.openedForm),
      useBaseResume: Boolean(e.useBaseResume),
      tailoringSince: typeof e.tailoringSince === "number" ? e.tailoringSince : null,
      updatedAt: e.updatedAt,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_ENTRIES);
}

/** The list with one job's progress changed and moved to the front. */
export function updateApplyProgress(
  list: ApplyProgressEntry[],
  job: Pick<Job, "job_id" | "job_title" | "company">,
  patch: ApplyProgressPatch,
  now: number,
): ApplyProgressEntry[] {
  const current = list.find((e) => e.jobId === job.job_id);
  const next: ApplyProgressEntry = {
    copied: [],
    openedForm: false,
    useBaseResume: false,
    tailoringSince: null,
    ...current,
    ...patch,
    jobId: job.job_id,
    title: job.job_title ?? "",
    company: job.company ?? "",
    updatedAt: now,
  };
  return [next, ...list.filter((e) => e.jobId !== job.job_id)].slice(0, MAX_ENTRIES);
}

export function isTailoring(entry: ApplyProgressEntry | null, now: number): boolean {
  return Boolean(entry?.tailoringSince && now - entry.tailoringSince < TAILORING_TIMEOUT_MS);
}

// --- Browser storage ---------------------------------------------------------------------------

export const NO_PROGRESS: ApplyProgressEntry[] = [];
let cache: { raw: string | null; list: ApplyProgressEntry[] } = { raw: null, list: NO_PROGRESS };

/** The saved list. Returns the same array until it changes, as useSyncExternalStore needs. */
export function readApplyProgress(): ApplyProgressEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== cache.raw) cache = { raw, list: parseApplyProgress(raw, Date.now()) };
  } catch {
    // Storage is off: keep what this page knows.
  }
  return cache.list;
}

function write(list: ApplyProgressEntry[]) {
  const raw = JSON.stringify(list);
  cache = { raw, list };
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // Storage is off or full: progress lasts until the page closes.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function saveApplyProgress(job: Pick<Job, "job_id" | "job_title" | "company">, patch: ApplyProgressPatch) {
  write(updateApplyProgress(readApplyProgress(), job, patch, Date.now()));
}

/** Forgets jobs that are applied to, passed on or gone. */
export function clearApplyProgress(...jobIds: string[]) {
  const list = readApplyProgress();
  const next = list.filter((e) => !jobIds.includes(e.jobId));
  if (next.length !== list.length) write(next);
}

export function subscribeApplyProgress(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}
