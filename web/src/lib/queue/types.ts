import type { ScrapedJob } from "@/lib/scraper/types";
import type { SorterAnswers } from "@/lib/sorter/types";

/** The job queue: every job a site showed, until it is read and compared with the plan. */

export type QueueSource = "linkedin" | "careers_future" | "remote_ok" | "greenhouse" | "lever" | "ashby";

export type QueueStatus = "waiting" | "reading" | "good" | "maybe" | "no" | "not_opened" | "closed" | "failed";

/** A job as a site lists it. */
export interface Listing {
  /** The id the job will have in the `jobs` table. */
  listingId: string;
  title: string;
  company: string | null;
  location: string | null;
  url: string | null;
  postedAt: string | null;
  /** What was searched for. Null when the site was read as a whole. */
  searchWord: string | null;
  /** Id of the plan's kind of work the search word belongs to. */
  direction: string | null;
  /** The whole job, when the site sends its text along with the list. */
  post?: ScrapedJob | null;
}

export interface AddResult {
  added: string[];
  /** In the queue already. */
  seen: string[];
  /** Same company and title as another job found lately. */
  repeats: string[];
}

export interface QueueRow {
  id: string;
  source: QueueSource;
  listing_id: string;
  title: string;
  company: string | null;
  location: string | null;
  url: string | null;
  posted_at: string | null;
  found_at: string;
  last_seen_at: string;
  search_words: string[];
  direction: string | null;
  title_score: number | null;
  title_plan_version: number | null;
  /** How likely the person can take a job in this place. Null until it is sorted. */
  place_fit: number | null;
  status: QueueStatus;
  score: number | null;
  reason: string | null;
  sorter: string | null;
  plan_version: number | null;
  claim_id: string | null;
  claimed_at: string | null;
  read_at: string | null;
  tries: number;
  next_try_at: string | null;
  post: ScrapedJob | null;
  answers: SorterAnswers | null;
  random_pick: boolean;
}

/** A job this visit is reading. Without a post, its page still has to be opened. */
export type ClaimedJob = QueueRow & { claim_id: string };

export interface JobOutcome {
  status: "good" | "maybe" | "no" | "closed";
  score?: number | null;
  reason?: string | null;
  sorter?: string | null;
  planVersion?: number | null;
  answers?: SorterAnswers | null;
}

/** A waiting job, without its text. */
export type WaitingJob = Pick<
  QueueRow,
  "id" | "source" | "listing_id" | "title" | "company" | "location" | "direction" | "title_score" | "title_plan_version" | "place_fit" | "posted_at" | "found_at"
> & { hasText: boolean };
