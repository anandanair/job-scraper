import type { Job } from "@/types";

/** Days a job stays in Maybe when the user does nothing with it. */
export const MAYBE_DAYS = 14;
const DAY_MS = 86_400_000;

type MaybeJob = Pick<Job, "job_state" | "maybe_since" | "scraped_at">;

export const isMaybe = (job: Pick<Job, "job_state">): boolean => job.job_state === "maybe";

/** Whole days until it leaves Maybe. 0 means today. */
export function maybeDaysLeft(job: MaybeJob, now: number = Date.now()): number {
  const since = Date.parse(job.maybe_since ?? job.scraped_at ?? "");
  return Number.isNaN(since) ? MAYBE_DAYS : Math.max(0, Math.ceil((since + MAYBE_DAYS * DAY_MS - now) / DAY_MS));
}

export function leavesText(job: MaybeJob, now?: number): string {
  const days = maybeDaysLeft(job, now);
  return days === 0 ? "Leaves today" : `Leaves in ${days} ${days === 1 ? "day" : "days"}`;
}

export type JobMove = "list" | "maybe";

export interface LimitDisagreement {
  limit: string;
  /** Where the user may want the job instead. */
  moveTo: JobMove;
}

/**
 * The sorter decides the tab without a line from the post. When the main AI has read the post and sees
 * a limit differently, the user can move the job.
 */
export function limitDisagreement(job: Pick<Job, "job_state" | "score_breakdown" | "moved_to_list_at" | "maybe_since">): LimitDisagreement | null {
  const { scored_by, explained_at, limits = [] } = job.score_breakdown ?? {};
  if (scored_by !== "sorter" || !explained_at) return null;
  const breaks = limits.find((l) => l.status === "broken" && l.quote);
  if (isMaybe(job)) {
    const wrong = limits.find((l) => l.sorter === "broken" && l.status !== "broken");
    return wrong && !breaks && !job.maybe_since ? { limit: wrong.limit, moveTo: "list" } : null;
  }
  return breaks && breaks.sorter !== "broken" && !job.moved_to_list_at ? { limit: breaks.limit, moveTo: "maybe" } : null;
}

/** Why the job is in Maybe after the user put it there. */
export function movedReason(job: Pick<Job, "score_breakdown">): string {
  const breaks = job.score_breakdown?.limits?.find((l) => l.status === "broken" && l.quote);
  return breaks ? `Breaks: ${breaks.limit}` : "You moved it here";
}

/** What a move changes. Undo sends the old values back, so the reason and the two weeks stay the same. */
export const MOVE_FIELDS = ["maybe_reason", "maybe_since", "moved_to_list_at", "is_interested"] as const;
export type MoveFields = Pick<Job, (typeof MOVE_FIELDS)[number]>;

/** Moves a job and returns it as it is now. For the browser. */
export async function moveJob(jobId: string, to: JobMove, before?: MoveFields): Promise<Job> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/move`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ to, before: before && Object.fromEntries(MOVE_FIELDS.map((f) => [f, before[f] ?? null])) }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || "Couldn't move that job. Try again.");
  return data as Job;
}
