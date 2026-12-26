import type { Job } from "@/types";
import type { JobListName, JobsTabCounts } from "@/lib/supabase/queries";
import { isMaybe } from "./maybe";
import { ACTIVE_UNAPPLIED_STATUSES } from "./statuses";

type ListedJob = Pick<Job, "job_state" | "is_interested" | "status" | "customized_resume_id" | "scraped_at">;

/**
 * The one list a job is on: Matches to decide, Interested after a thumbs up, Maybe for unsure ones.
 * Null when it is on none, because the user passed on it or applied.
 */
export function listOf(job: Pick<Job, "job_state" | "is_interested" | "status">): JobListName | null {
  if (job.is_interested === false || (job.status && !ACTIVE_UNAPPLIED_STATUSES.includes(job.status))) return null;
  if (isMaybe(job)) return "maybe";
  return job.is_interested ? "interested" : "matches";
}

const NONE: Required<JobsTabCounts> = { matchesCount: 0, interestedCount: 0, readyCount: 0, maybeCount: 0, matchesTodayCount: 0 };

function share(job: ListedJob | null, now: number): Required<JobsTabCounts> {
  const list = job && listOf(job);
  if (!job || !list) return NONE;
  return {
    matchesCount: list === "matches" ? 1 : 0,
    interestedCount: list === "interested" ? 1 : 0,
    readyCount: list === "interested" && job.customized_resume_id ? 1 : 0,
    maybeCount: list === "maybe" ? 1 : 0,
    matchesTodayCount: list === "matches" && now - Date.parse(job.scraped_at ?? "") < 86_400_000 ? 1 : 0,
  };
}

/** The numbers on the tabs after a job went from one state to another. */
export function changeCounts(counts: JobsTabCounts, before: ListedJob | null, after: ListedJob | null, now: number = Date.now()): JobsTabCounts {
  const [was, is] = [share(before, now), share(after, now)];
  const next = (key: keyof JobsTabCounts) => Math.max(0, (counts[key] ?? 0) + is[key] - was[key]);
  return {
    matchesCount: next("matchesCount"),
    interestedCount: next("interestedCount"),
    readyCount: next("readyCount"),
    maybeCount: next("maybeCount"),
    matchesTodayCount: next("matchesTodayCount"),
  };
}
