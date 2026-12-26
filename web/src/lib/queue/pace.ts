import { SEARCHES_PER_RUN } from "@/lib/plan/rotation";
import type { PlanSourceId } from "@/lib/plan/types";

/** How much one visit does. A day starts at midnight in the user's time zone. */

/** `behind` is for a computer that was off, and for a visit the user asked for. */
export const LINKEDIN_WORDS = { perDay: SEARCHES_PER_RUN, visit: 2, behind: 4 };
/** The day's number is in linkedin-limit.ts, because it changes. */
export const LINKEDIN_POSTS = { visit: 5, behind: 10 };
export const EASY_POSTS = { perDay: 40, visit: 10 };
/** Jobs whose text is here already cost no page, only a question to the sorter. */
export const TEXTS_PER_VISIT = 10;
/** The first search after setup is short, for each site, so the first jobs are there in a few minutes. */
export const QUICK_WORDS = 2;
export const QUICK_POSTS = 5;
/** Jobs on the list that have no score yet. */
export const UNSCORED_PER_VISIT = 10;

/** LinkedIn's work is spread over the day up to this hour. */
const SPREAD_HOURS = 16;
/** Good jobs wanted a day, over all sites. */
const GOOD_JOBS_PER_DAY = 30;

export interface PaceInput {
  perDay: number;
  /** Done today, by every computer on this database. */
  done: number;
  visit: number;
  behind: number;
  /** Local hour, 0 to 23. */
  hour: number;
  /** The user asked for this visit: the pace doesn't matter, the day's limit does. */
  hurry: boolean;
}

/** How much of the day's work this visit does. */
export function amountDue({ perDay, done, visit, behind, hour, hurry }: PaceInput): number {
  const left = Math.max(0, perDay - done);
  if (hurry) return Math.min(left, behind);
  const due = Math.ceil(perDay * Math.min(1, (hour + 1) / SPREAD_HOURS)) - done;
  if (due <= 0) return 0;
  return Math.min(left, due > visit ? behind : visit);
}

/** The day's goal of good jobs for each switched-on site: an even share, at least 1. */
export function dailyGoals(sites: PlanSourceId[]): Map<PlanSourceId, number> {
  const share = Math.floor(GOOD_JOBS_PER_DAY / Math.max(1, sites.length));
  const extra = GOOD_JOBS_PER_DAY % Math.max(1, sites.length);
  return new Map(sites.map((site, i) => [site, Math.max(1, share + (i < extra ? 1 : 0))]));
}
