import { randomUUID } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfTodayIso } from "@/lib/daily-limits";
import type { ScrapedJob } from "@/lib/scraper/types";
import type { AddResult, ClaimedJob, JobOutcome, Listing, QueueRow, QueueSource, WaitingJob } from "./types";

/**
 * Everything that reads or writes `job_queue`. Errors are thrown: a visit that can't use the queue
 * has to stop, because going on would open pages twice or lose results.
 */

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** A job that wasn't read by then leaves the queue. Read jobs lose their text after the same time. */
export const QUEUE_DAYS = 14;
/** Rows the sites stopped showing are deleted after this. */
const FORGET_DAYS = 90;
/** Longer than any visit takes, waiting for LinkedIn included. */
const CLAIM_HOURS = 2;
export const MAX_TRIES = 3;
/** A bit less than a day, so a visit at the same time tomorrow can try again. */
const RETRY_HOURS = 20;

const TABLE = "job_queue";
/** Rows per database call; Supabase returns 1,000 at most. */
const PAGE = 500;

const ago = (ms: number, now: Date) => new Date(now.getTime() - ms).toISOString();

function check(error: { message: string } | null, doing: string): void {
  if (error) throw new Error(`Job queue: couldn't ${doing} (${error.message}).`);
}

/** Every row of a query, however many there are. The query must be in a fixed order. */
export async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  doing: string
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    check(error, doing);
    const got = (data ?? []) as T[];
    rows.push(...got);
    if (got.length < PAGE) return rows;
  }
}

/** Adds one page of listings from one site. */
export async function addListings(supabase: SupabaseClient, source: QueueSource, listings: Listing[]): Promise<AddResult> {
  if (listings.length === 0) return { added: [], seen: [], repeats: [] };
  const { data, error } = await supabase.rpc("queue_add_listings", {
    p_source: source,
    p_rows: listings.map((l) => ({
      listing_id: l.listingId,
      title: l.title,
      company: l.company,
      location: l.location,
      url: l.url,
      posted_at: l.postedAt,
      search_word: l.searchWord?.trim().toLowerCase() || null,
      direction: l.direction,
      post: l.post ?? null,
    })),
    p_repeat_days: QUEUE_DAYS,
  });
  check(error, "add jobs");
  return data as AddResult;
}

/**
 * Takes a waiting job for this visit, or returns null when another visit was faster or it isn't
 * time to try again. A job whose text is already here doesn't count as a page opened today.
 */
export async function claimJob(
  supabase: SupabaseClient,
  job: { id: string; hasText: boolean },
  now: Date = new Date(),
  randomPick = false
): Promise<ClaimedJob | null> {
  const at = now.toISOString();
  const { data, error } = await supabase
    .from(TABLE)
    .update({ status: "reading", claim_id: randomUUID(), claimed_at: at, ...(randomPick ? { random_pick: true } : {}), ...(job.hasText ? {} : { read_at: at }) })
    .eq("id", job.id)
    .eq("status", "waiting")
    .or(`next_try_at.is.null,next_try_at.lte.${at}`)
    .select("*");
  check(error, "take a job");
  return ((data ?? [])[0] as ClaimedJob | undefined) ?? null;
}

/** Changes a job only while this visit still holds it. False when it lost the job. */
async function updateClaimed(supabase: SupabaseClient, job: ClaimedJob, values: Partial<QueueRow>, doing: string): Promise<boolean> {
  const { data, error } = await supabase
    .from(TABLE)
    .update(values)
    .eq("id", job.id)
    .eq("status", "reading")
    .eq("claim_id", job.claim_id)
    .select("id");
  check(error, doing);
  return (data ?? []).length > 0;
}

/** Keeps the text as soon as it was read, so the page never has to be opened again. */
export const savePost = (supabase: SupabaseClient, job: ClaimedJob, post: ScrapedJob): Promise<boolean> =>
  updateClaimed(supabase, job, { post }, "save a job's text");

export const finishJob = (supabase: SupabaseClient, job: ClaimedJob, outcome: JobOutcome): Promise<boolean> =>
  updateClaimed(
    supabase,
    job,
    {
      status: outcome.status,
      score: outcome.score ?? null,
      reason: outcome.reason ?? null,
      sorter: outcome.sorter ?? null,
      plan_version: outcome.planVersion ?? null,
      answers: outcome.answers ?? null,
      claim_id: null,
    },
    "save a result"
  );

/** Puts a job back because something else went wrong, such as the sorter being unavailable. */
export const releaseJob = (supabase: SupabaseClient, job: ClaimedJob): Promise<boolean> =>
  updateClaimed(supabase, job, { status: "waiting", claim_id: null }, "put a job back");

/** This job couldn't be read or checked. It gets another try tomorrow, and leaves the queue after the last one. */
export function failJob(supabase: SupabaseClient, job: ClaimedJob, reason: string, now: Date = new Date()): Promise<boolean> {
  const tries = job.tries + 1;
  const last = tries >= MAX_TRIES;
  return updateClaimed(
    supabase,
    job,
    {
      status: last ? "failed" : "waiting",
      reason,
      tries,
      next_try_at: last ? null : new Date(now.getTime() + RETRY_HOURS * HOUR_MS).toISOString(),
      claim_id: null,
    },
    "note a failed try"
  );
}

/** The jobs of these sources that can be read now. */
export async function listWaiting(supabase: SupabaseClient, sources: QueueSource[], now: Date = new Date()): Promise<WaitingJob[]> {
  const waiting = (columns: string) =>
    supabase
      .from(TABLE)
      .select(columns)
      .in("source", sources)
      .eq("status", "waiting")
      .or(`next_try_at.is.null,next_try_at.lte.${now.toISOString()}`)
      .order("id");
  const [jobs, withText] = await Promise.all([
    readAll<Omit<WaitingJob, "hasText">>(
      (from, to) =>
        waiting("id, source, listing_id, title, company, location, direction, title_score, title_plan_version, place_fit, posted_at, found_at").range(from, to),
      "list waiting jobs"
    ),
    readAll<{ id: string }>((from, to) => waiting("id").not("post", "is", null).range(from, to), "list waiting jobs"),
  ]);
  const texts = new Set(withText.map((job) => job.id));
  return jobs.map((job) => ({ ...job, hasText: texts.has(job.id) }));
}

/** Saves how promising these titles are and how their places fit. A null title couldn't be judged. */
export async function saveOrder(
  supabase: SupabaseClient,
  jobs: { job: WaitingJob; title: number | null; place: number }[],
  planVersion: number
): Promise<void> {
  for (let i = 0; i < jobs.length; i += PAGE) {
    const { error } = await supabase.from(TABLE).upsert(
      jobs.slice(i, i + PAGE).map(({ job, title, place }) => ({
        id: job.id,
        // Needed by the insert half of an upsert, although the rows exist.
        source: job.source,
        listing_id: job.listing_id,
        title: job.title,
        title_score: title,
        place_fit: place,
        title_plan_version: planVersion,
      })),
      { onConflict: "id" }
    );
    check(error, "save the reading order");
  }
}

/** Jobs that were a maybe or a no under an older plan wait again. Their text is here, so no page is opened. */
export async function recheckOldResults(supabase: SupabaseClient, planVersion: number): Promise<void> {
  const { error } = await supabase
    .from(TABLE)
    .update({ status: "waiting" })
    .in("status", ["maybe", "no"])
    .not("post", "is", null)
    .neq("plan_version", planVersion);
  check(error, "put jobs back after a plan change");
}

export interface DayCount {
  /** Pages opened. */
  opened: number;
  /** Jobs taken by a visit, whether a page was opened or not. */
  taken: number;
  good: number;
  /** Jobs taken for each kind of work. */
  byDirection: Map<string | null, number>;
}

/** What was done today on a site, in the user's time zone, by every computer on this database. */
export async function countToday(
  supabase: SupabaseClient,
  sources: QueueSource[],
  timezone: string | null | undefined,
  now: Date = new Date()
): Promise<DayCount> {
  const midnight = startOfTodayIso(timezone, now);
  const rows = await readAll<Pick<QueueRow, "status" | "direction" | "read_at">>(
    (from, to) => supabase.from(TABLE).select("status, direction, read_at").in("source", sources).gte("claimed_at", midnight).order("id").range(from, to),
    "count today's jobs"
  );
  const byDirection = new Map<string | null, number>();
  for (const { direction } of rows) byDirection.set(direction, (byDirection.get(direction) ?? 0) + 1);
  return {
    opened: rows.filter((r) => r.read_at && Date.parse(r.read_at) >= Date.parse(midnight)).length,
    taken: rows.length,
    good: rows.filter((r) => r.status === "good").length,
    byDirection,
  };
}

/** Frees jobs of a crashed visit, and removes what is too old. Safe to run at any time. */
export async function tidyQueue(supabase: SupabaseClient, now: Date = new Date()): Promise<void> {
  const queue = () => supabase.from(TABLE);
  const old = ago(QUEUE_DAYS * DAY_MS, now);

  const freed = await queue()
    .update({ status: "waiting", claim_id: null })
    .eq("status", "reading")
    .lt("claimed_at", ago(CLAIM_HOURS * HOUR_MS, now));
  check(freed.error, "free jobs of a stopped visit");

  const expired = await queue().update({ status: "not_opened", post: null }).eq("status", "waiting").lt("found_at", old);
  check(expired.error, "remove jobs that waited too long");

  const emptied = await queue()
    .update({ post: null })
    .in("status", ["good", "maybe", "no", "closed", "failed"])
    .not("post", "is", null)
    .lt("claimed_at", old);
  check(emptied.error, "remove old job texts");

  const deleted = await queue()
    .delete()
    .not("status", "in", "(waiting,reading)")
    .lt("last_seen_at", ago(FORGET_DAYS * DAY_MS, now));
  check(deleted.error, "remove old jobs");
}
