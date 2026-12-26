import type { DirectionPriority } from "@/lib/plan/types";

/**
 * Which job is read next. The cut-offs come from the 40 jobs the user marked
 * (docs/phase-2-job-queue.md, step 3).
 */

/** Titles below this only get a turn when nothing better waits. All 9 good jobs were above it. */
export const PROMISING_TITLE = 0.4;
/** Titles still opened after the site's daily goal is reached. 8 of the 9 good jobs were above it. */
export const STRONG_TITLE = 0.7;
/** Below this the person clearly can't take a job there, so it is never opened. */
export const WRONG_PLACE = 0.3;
/** Below this the place is unclear, and the job waits behind equally promising ones. */
export const CLEAR_PLACE = 0.6;
/** Counts for a title the sorter couldn't judge, and for a place that isn't given. */
const UNKNOWN_TITLE = 0.3;
export const UNKNOWN_PLACE = 0.5;

/** One in this many reads is a low-ranked title, to see what the title order misses. */
const RANDOM_READS = 0.1;
/** Titles this close count as equal, and the newer job goes first. */
const TITLE_STEP = 0.05;
const WEIGHT: Record<DirectionPriority, number> = { main: 3, fine: 1 };

export interface Candidate {
  id: string;
  direction: string | null;
  title_score: number | null;
  place_fit: number | null;
  posted_at: string | null;
  found_at: string;
}

export interface NextInput {
  /** How often each kind of work was read today on this site. Jobs without one count under null. */
  reads: Map<string | null, number>;
  /** Kinds of work in the plan. Others count as a main goal: company pages have none. */
  priorities: Map<string, DirectionPriority>;
  goalReached: boolean;
  random?: () => number;
}

const title = (job: Candidate) => job.title_score ?? UNKNOWN_TITLE;
const place = (job: Candidate) => job.place_fit ?? UNKNOWN_PLACE;
const step = (job: Candidate) => Math.round(title(job) / TITLE_STEP);
const age = (job: Candidate) => Date.parse(job.posted_at ?? job.found_at) || 0;

export const inWrongPlace = (job: Pick<Candidate, "place_fit">): boolean => job.place_fit !== null && job.place_fit < WRONG_PLACE;

const isPromising = (job: Candidate) => title(job) >= PROMISING_TITLE;
const isClear = (job: Candidate) => place(job) >= CLEAR_PLACE;

/** Promising titles first, and within each half the clear places first. */
const bestFirst = (a: Candidate, b: Candidate) =>
  Number(isPromising(b)) - Number(isPromising(a)) || Number(isClear(b)) - Number(isClear(a)) || step(b) - step(a) || age(b) - age(a);

export function pickNext<J extends Candidate>(
  jobs: J[],
  { reads, priorities, goalReached, random = Math.random }: NextInput
): { job: J; randomPick: boolean } | null {
  const open = jobs.filter((job) => !inWrongPlace(job));
  if (goalReached) {
    const strong = open.filter((job) => title(job) >= STRONG_TITLE).sort(bestFirst);
    return strong.length ? { job: strong[0], randomPick: false } : null;
  }

  const promising = open.filter(isPromising).sort(bestFirst);
  if (promising.length > 0) {
    const low = open.filter((job) => !isPromising(job));
    if (low.length > 0 && random() < RANDOM_READS) {
      return { job: low[Math.min(low.length - 1, Math.floor(random() * low.length))], randomPick: true };
    }
    // The next read goes to whichever kind of work is furthest below its share.
    const turn = (job: J) => ((reads.get(job.direction) ?? 0) + 1) / WEIGHT[priorities.get(job.direction ?? "") ?? "main"];
    const group = promising.filter((job) => isClear(job) === isClear(promising[0]));
    const best = group.reduce((a, b) => (turn(b) < turn(a) ? b : a));
    return { job: best, randomPick: false };
  }
  const rest = open.sort(bestFirst);
  return rest.length ? { job: rest[0], randomPick: false } : null;
}
