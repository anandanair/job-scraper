import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ScrapedJob } from "@/lib/scraper/types";
import { addListings, claimJob, countOpenedToday, failJob, finishJob, MAX_TRIES, releaseJob, savePost, tidyQueue } from "./store";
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
const claimed = async (id = "1", now?: Date) => (await claimJob(supabase, await added(id), now))!;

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
    const claims = await Promise.all([claimJob(supabase, job), claimJob(supabase, job)]);
    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  it("can't be finished by a visit that lost the job", async () => {
    const first = await claimed();
    await db.exec("UPDATE job_queue SET claimed_at = now() - interval '3 hours'");
    await tidyQueue(supabase);
    const second = (await claimJob(supabase, await row("1")))!;
    expect(await finishJob(supabase, first, { status: "no" })).toBe(false);
    expect(await savePost(supabase, first, post)).toBe(false);
    expect(await finishJob(supabase, second, { status: "good", score: 82, sorter: "google", planVersion: 7 })).toBe(true);
    expect(await row("1")).toMatchObject({ status: "good", score: 82, sorter: "google", plan_version: 7, claim_id: null });
  });

  it("puts a job back with its text, and doesn't open its page again", async () => {
    const job = await claimed("1", new Date("2026-12-26T10:00:00Z"));
    await savePost(supabase, job, post);
    expect(await releaseJob(supabase, job)).toBe(true);
    const again = await claimJob(supabase, await row("1"), new Date("2026-12-27T10:00:00Z"));
    expect(again).toMatchObject({ post, tries: 0, status: "reading" });
    expect(new Date(again!.read_at!).toISOString()).toBe("2026-12-26T10:00:00.000Z");
  });

  it("tries a failed job again the next day, and gives up after the last try", async () => {
    let now = new Date("2026-12-26T10:00:00Z");
    await added();
    for (let i = 1; i <= MAX_TRIES; i++) {
      const job = (await claimJob(supabase, await row("1"), now))!;
      await failJob(supabase, job, "Couldn't read the page", now);
      expect(await claimJob(supabase, await row("1"), new Date(now.getTime() + 3_600_000))).toBeNull();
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
  await claimJob(supabase, withText, new Date("2026-12-26T01:00:00Z"));
  const now = new Date("2026-12-26T02:00:00Z");
  expect(await countOpenedToday(supabase, "linkedin", "Asia/Singapore", now)).toBe(1);
  expect(await countOpenedToday(supabase, "linkedin", "UTC", now)).toBe(0);
  expect(await countOpenedToday(supabase, "careers_future", "Asia/Singapore", now)).toBe(0);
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
