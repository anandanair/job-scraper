import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ScrapedJob } from "@/lib/scraper/types";
import { addListings, claimJob, countToday, failJob, finishJob, listWaiting, MAX_TRIES, recheckOldResults, releaseJob, saveOrder, savePost, tidyQueue } from "./store";
import { openTestDb } from "./test-db";
import type { Listing, QueueRow } from "./types";

let db: PGlite;
let supabase: SupabaseClient;

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
}, 60_000);
beforeEach(async () => void (await db.exec("DELETE FROM job_queue")));
afterAll(() => db.close());

const listing = (id: string, more: Partial<Listing> = {}): Listing => ({
  listingId: id,
  title: `Nurse ${id}`,
  company: "City Hospital",
  location: "Leeds",
  url: `https://example.com/${id}`,
  postedAt: "2026-12-25T00:00:00Z",
  searchWord: "Ward Nurse",
  direction: "ward",
  ...more,
});
const post = { job_id: "1", description: "It's a ward job.", provider: "linkedin" } as ScrapedJob;
const row = async (id: string) => (await db.query<QueueRow>("SELECT * FROM job_queue WHERE listing_id = $1", [id])).rows[0];
const added = async (id = "1", more: Partial<Listing> = {}) => {
  await addListings(supabase, "linkedin", [listing(id, more)]);
  return row(id);
};
const claim = (job: QueueRow, now?: Date) => claimJob(supabase, { id: job.id, hasText: Boolean(job.post) }, now);
const claimed = async (id = "1", now?: Date) => (await claim(await added(id), now))!;

describe("adding jobs", () => {
  it("keeps one row for a job found by two searches", async () => {
    expect(await addListings(supabase, "linkedin", [listing("1"), listing("2")])).toEqual({ added: ["1", "2"], seen: [], repeats: [] });
    const again = [listing("1", { searchWord: "staff nurse", direction: "staff" }), listing("2")];
    expect(await addListings(supabase, "linkedin", again)).toEqual({ added: [], seen: ["1", "2"], repeats: [] });
    expect(await row("1")).toMatchObject({ search_words: ["ward nurse", "staff nurse"], direction: "staff", status: "waiting" });
    expect((await row("2")).search_words).toEqual(["ward nurse"]);
  });

  it("doesn't queue a repost, on the same site or another one", async () => {
    await added("1", { title: "Ward Nurse" });
    const repost = listing("9", { title: "ward nurse ", company: "CITY HOSPITAL" });
    expect((await addListings(supabase, "linkedin", [repost])).repeats).toEqual(["9"]);
    expect((await addListings(supabase, "careers_future", [repost])).repeats).toEqual(["9"]);
  });

  it("queues a company's openings in different places, but not twice in one place", async () => {
    const [dublin, singapore, again] = [listing("1", { location: "Dublin" }), listing("2", { location: "Singapore" }), listing("3", { location: "singapore " })].map(
      (job) => ({ ...job, title: "Office Cook" })
    );
    expect(await addListings(supabase, "greenhouse", [dublin, singapore, again])).toEqual({ added: ["1", "2"], seen: [], repeats: ["3"] });
    expect((await addListings(supabase, "linkedin", [singapore])).repeats).toEqual(["2"]);
  });

  it("queues a repost when the first one closed or is old, and jobs without a company", async () => {
    await added("1", { title: "Ward Nurse" });
    await db.exec("UPDATE job_queue SET status = 'closed'");
    expect((await addListings(supabase, "linkedin", [listing("2", { title: "Ward Nurse" })])).added).toEqual(["2"]);
    await db.exec("UPDATE job_queue SET found_at = now() - interval '15 days'");
    expect((await addListings(supabase, "linkedin", [listing("3", { title: "Ward Nurse" })])).added).toEqual(["3"]);
    const unnamed = [listing("4", { company: null, title: "Cook" }), listing("5", { company: null, title: "Cook" })];
    expect((await addListings(supabase, "linkedin", unnamed)).added).toEqual(["4", "5"]);
  });
});

describe("reading a job", () => {
  it("goes to only one of two visits", async () => {
    const job = await added();
    const claims = await Promise.all([claim(job), claim(job)]);
    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  it("can't be finished by a visit that lost the job", async () => {
    const first = await claimed();
    await db.exec("UPDATE job_queue SET claimed_at = now() - interval '3 hours'");
    await tidyQueue(supabase);
    const second = (await claim(await row("1")))!;
    expect(await finishJob(supabase, first, { status: "no" })).toBe(false);
    expect(await savePost(supabase, first, post)).toBe(false);
    expect(await finishJob(supabase, second, { status: "good", score: 82, sorter: "google", planVersion: 7 })).toBe(true);
    expect(await row("1")).toMatchObject({ status: "good", score: 82, sorter: "google", plan_version: 7, claim_id: null });
  });

  it("puts a job back with its text, and doesn't open its page again", async () => {
    const job = await claimed("1", new Date("2026-12-26T10:00:00Z"));
    await savePost(supabase, job, post);
    expect(await releaseJob(supabase, job)).toBe(true);
    const again = await claim(await row("1"), new Date("2026-12-27T10:00:00Z"));
    expect(again).toMatchObject({ post, tries: 0, status: "reading" });
    expect(new Date(again!.read_at!).toISOString()).toBe("2026-12-26T10:00:00.000Z");
  });

  it("tries a failed job again the next day, and gives up after the last try", async () => {
    let now = new Date("2026-12-26T10:00:00Z");
    await added();
    for (let i = 1; i <= MAX_TRIES; i++) {
      const job = (await claim(await row("1"), now))!;
      await failJob(supabase, job, "Couldn't read the page", now);
      expect(await claim(await row("1"), new Date(now.getTime() + 3_600_000))).toBeNull();
      now = new Date(now.getTime() + 86_400_000);
    }
    expect(await row("1")).toMatchObject({ status: "failed", tries: MAX_TRIES, reason: "Couldn't read the page" });
  });
});

it("counts today's opened pages in the user's time zone", async () => {
  // Midnight in Singapore is 16:00 UTC.
  await claimed("1", new Date("2026-12-25T15:59:00Z"));
  await claimed("2", new Date("2026-12-25T16:01:00Z"));
  const withText = await added("3", { post });
  await claim(withText, new Date("2026-12-26T01:00:00Z"));
  const now = new Date("2026-12-26T02:00:00Z");
  expect(await countToday(supabase, ["linkedin"], "Asia/Singapore", now)).toMatchObject({ opened: 1 });
  expect(await countToday(supabase, ["linkedin"], "UTC", now)).toMatchObject({ opened: 0 });
  expect(await countToday(supabase, ["careers_future"], "Asia/Singapore", now)).toMatchObject({ opened: 0 });
});

it("tidies only what is too old", async () => {
  const text = `'{"description":"x"}'`;
  await db.exec(`
    INSERT INTO job_queue (source, listing_id, title, status, found_at, claimed_at, last_seen_at, post) VALUES
      ('linkedin', 'fresh', 'a', 'waiting', now() - interval '13 days', NULL, now(), ${text}),
      ('linkedin', 'waited', 'b', 'waiting', now() - interval '15 days', NULL, now(), ${text}),
      ('linkedin', 'busy', 'c', 'reading', now(), now() - interval '1 hour', now(), NULL),
      ('linkedin', 'crashed', 'd', 'reading', now(), now() - interval '3 hours', now(), NULL),
      ('linkedin', 'read', 'e', 'good', now() - interval '20 days', now() - interval '13 days', now(), ${text}),
      ('linkedin', 'read-long-ago', 'f', 'no', now() - interval '80 days', now() - interval '70 days', now(), ${text}),
      ('linkedin', 'gone', 'g', 'no', now() - interval '95 days', now() - interval '95 days', now() - interval '91 days', NULL),
      ('linkedin', 'still-listed', 'h', 'not_opened', now() - interval '95 days', NULL, now(), NULL);
  `);
  await tidyQueue(supabase);
  const { rows } = await db.query<{ id: string }>(
    "SELECT listing_id || ' ' || status || CASE WHEN post IS NULL THEN '' ELSE ' +text' END AS id FROM job_queue ORDER BY listing_id"
  );
  expect(rows.map((r) => r.id).sort()).toEqual(
    ["busy reading", "crashed waiting", "fresh waiting +text", "read good +text", "read-long-ago no", "still-listed not_opened", "waited not_opened"].sort()
  );
});

describe("the reading order", () => {
  const listed = async () => (await listWaiting(supabase, ["linkedin"])).sort((a, b) => a.listing_id.localeCompare(b.listing_id));

  it("is saved for many jobs at once, without touching anything else", async () => {
    await addListings(supabase, "linkedin", Array.from({ length: 1100 }, (_, i) => listing(String(1000 + i), i === 0 ? { post } : {})));
    const jobs = await listed();
    expect(jobs).toHaveLength(1100);
    expect(jobs.filter((j) => j.hasText).map((j) => j.listing_id)).toEqual(["1000"]);
    await saveOrder(supabase, jobs.map((job, i) => ({ job, title: i ? 0.8 : null, place: 1 })), 3);
    expect(await row("1000")).toMatchObject({ title_score: null, place_fit: 1, title_plan_version: 3, status: "waiting", post, url: "https://example.com/1000" });
    expect((await row("2099")).title_score).toBeCloseTo(0.8);
  });

  it("holds jobs that were a maybe or a no under an older plan, but not good ones", async () => {
    for (const [id, status, planVersion] of [["1", "no", 1], ["2", "maybe", 1], ["3", "good", 1], ["4", "no", 2]] as const) {
      const job = await claimed(id);
      await savePost(supabase, job, post);
      await finishJob(supabase, job, { status, planVersion });
    }
    await recheckOldResults(supabase, 2);
    expect((await listed()).map((j) => [j.listing_id, j.hasText])).toEqual([["1", true], ["2", true]]);
  });
});
