import type { LinkedInConfig } from "@/lib/scraper/types";

/** About how long the rest of a visit takes. Most of it is waiting on purpose, so it can be worked out. */

export interface WorkLeft {
  /** LinkedIn search words, up to three pages each. */
  words: number;
  /** LinkedIn job pages. */
  pages: number;
  /** Other sites still to search. */
  easySites: number;
  /** Jobs of the other sites, and LinkedIn jobs whose text is here already. */
  easyJobs: number;
  /** New titles still have to be sorted. */
  sorting: boolean;
}

type Delays = Partial<Pick<LinkedInConfig, "searchQueryMinDelay" | "searchQueryMaxDelay" | "detailFetchMinDelay" | "detailFetchMaxDelay">>;

/** Three result pages of one word, with the pauses between them. */
const WORD_MS = 28_000;
/** Loading a page and asking the sorter about it. */
const CHECK_MS = 3_000;
const EASY_SITE_MS = 10_000;
const EASY_JOB_MS = 4_500;
const SORT_MS = 10_000;
/** Saving the last things. Also keeps the estimate above zero while there is something to do. */
const FINISH_MS = 5_000;

const middle = (min: number, max: number) => ((min + max) / 2) * 1000;

export function timeFor({ words, pages, easySites, easyJobs, sorting }: WorkLeft, delays: Delays = {}): number {
  const betweenWords = middle(delays.searchQueryMinDelay ?? 15, delays.searchQueryMaxDelay ?? 27);
  const beforePage = middle(delays.detailFetchMinDelay ?? 12, delays.detailFetchMaxDelay ?? 22);
  return (
    words * WORD_MS +
    Math.max(0, words - 1) * betweenWords +
    pages * (beforePage + CHECK_MS) +
    easySites * EASY_SITE_MS +
    easyJobs * EASY_JOB_MS +
    (sorting ? SORT_MS : 0) +
    FINISH_MS
  );
}
