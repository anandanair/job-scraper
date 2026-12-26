import type { Job } from "@/types";
import { isMaybe } from "@/lib/jobs/maybe";
import type { JobsTabCounts } from "@/lib/supabase/queries";

/**
 * Remembers the jobs list while one of its jobs is open, so going back shows the same jobs at the
 * same place instead of only the first batch from the top. Kept in memory: a reload starts fresh.
 */
export interface ListSnapshot {
  /** The list and its filters, from listKey(). */
  key: string;
  /** The job that was opened. The list's address carries it too, which is how Back is recognised. */
  openedId: string;
  jobs: Job[];
  total: number;
  counts: JobsTabCounts;
  scrollTop: number;
}

let snapshot: ListSnapshot | null = null;
/** Jobs applied to or passed on since the snapshot was taken. */
const gone = new Set<string>();
const changes = new Map<string, Partial<Job>>();

/** Same list and same filters give the same key, whatever the order or the opened job. */
export function listKey(tab: string, params: URLSearchParams): string {
  const filters = [...params.entries()].filter(([name]) => name !== "selectedJobId" && name !== "page");
  return `${tab}?${new URLSearchParams(filters.sort(([a], [b]) => a.localeCompare(b)))}`;
}

export function rememberList(next: ListSnapshot) {
  snapshot = next;
  gone.clear();
  changes.clear();
}

/** The list as it was left, minus the jobs dealt with since. Null when this isn't a return to it. */
export function recallList(key: string, openedId: string | null): ListSnapshot | null {
  if (!snapshot || !openedId || snapshot.key !== key || snapshot.openedId !== openedId) return null;
  const maybeList = key.startsWith("maybe?");
  const jobs = snapshot.jobs
    .map((job) => ({ ...job, ...changes.get(job.job_id) }))
    // Moved to the other list since: not here any more.
    .filter((job) => !gone.has(job.job_id) && (!changes.has(job.job_id) || isMaybe(job) === maybeList));
  return { ...snapshot, jobs, total: Math.max(0, snapshot.total - (snapshot.jobs.length - jobs.length)) };
}

/** Applied or passed: leave the job out of the remembered list. `false` brings it back (Undo). */
export function setGoneFromList(jobId: string, isGone = true) {
  if (isGone) gone.add(jobId);
  else gone.delete(jobId);
}

/** The job changed while it was open (a resume was made, a new score). */
export function updateRememberedJob(jobId: string, change: Partial<Job>) {
  changes.set(jobId, { ...changes.get(jobId), ...change });
}
