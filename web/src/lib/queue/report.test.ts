import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dayBounds, getDayReport, getReportList, LIST_SIZE } from "./report";
import { openTestDb } from "./test-db";

let db: PGlite;
let supabase: SupabaseClient;
const now = new Date("2026-12-26T14:00:00Z");
const kinds = [{ id: "ward", name: "Ward nurse" }];
const report = (back = 0, timezone = "UTC") => getDayReport(supabase, { back, timezone, kinds, now });
const list = (which: "left_out" | "waiting", back = 0, offset = 0) => getReportList(supabase, { list: which, back, offset, timezone: "UTC", now });

type Values = Partial<Record<"source" | "status" | "direction" | "found_at" | "claimed_at" | "read_at" | "reason" | "title" | "url", string> & { score: number; title_score: number; place_fit: number; tries: number; random_pick: boolean }>;
let id = 0;
async function add(values: Values): Promise<string> {
  const row = { source: "linkedin", title: "Nurse", status: "waiting", found_at: "2026-12-20T00:00:00Z", listing_id: `job${++id}`, ...values };
  const names = Object.keys(row);
  await db.query(`INSERT INTO job_queue (${names.join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(row));
  return row.listing_id;
}

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
}, 60_000);
beforeEach(() => db.exec("DELETE FROM job_queue; DELETE FROM jobs; DELETE FROM automation_runs"));
afterAll(() => db.close());

describe("a day", () => {
  it("runs from midnight to midnight where the user lives, also when the clock changes", () => {
    expect(dayBounds("Asia/Singapore", 0, now)).toEqual({ start: "2026-12-25T16:00:00.000Z", end: "2026-12-26T16:00:00.000Z" });
    expect(dayBounds("Asia/Singapore", 1, now)).toEqual({ start: "2026-12-24T16:00:00.000Z", end: "2026-12-25T16:00:00.000Z" });
    // Clocks in London went back on 25 October 2026.
    const after = new Date("2026-10-26T10:00:00Z");
    expect(dayBounds("Europe/London", 1, after)).toEqual({ start: "2026-10-24T23:00:00.000Z", end: "2026-10-26T00:00:00.000Z" });
  });

  it("adds up, by site and by kind of work, and counts nothing twice", async () => {
    const today = "2026-12-26T09:00:00Z";
    const yesterday = "2026-12-25T09:00:00Z";
    await add({ found_at: today, direction: "ward" });
    await add({ found_at: today, claimed_at: today, read_at: today, status: "good", direction: "ward" });
    await add({ found_at: yesterday, claimed_at: today, read_at: yesterday, status: "maybe", direction: "ward" }); // its text was there already
    await add({ claimed_at: today, read_at: today, status: "no", source: "lever" });
    await add({ claimed_at: today, read_at: today, status: "closed", direction: "gone" });
    await add({ claimed_at: today, read_at: today, status: "waiting", tries: 1 }); // tries again tomorrow
    await add({ claimed_at: today, read_at: today, status: "good", random_pick: true });
    await add({ claimed_at: today, read_at: today, status: "no", random_pick: true });
    await add({ claimed_at: yesterday, read_at: yesterday, status: "good" });

    const r = await report();
    expect(r.day).toBe("2026-12-26");
    expect(r.counts).toEqual({ found: 2, opened: 6, good: 2, maybe: 1, no: 2, closed: 1, failed: 1 });
    for (const parts of [r.sites, r.kinds]) {
      for (const key of Object.keys(r.counts) as (keyof typeof r.counts)[]) {
        expect(parts.reduce((n, p) => n + p.counts[key], 0), key).toBe(r.counts[key]);
      }
    }
    expect(r.sites.map((s) => s.id).sort()).toEqual(["ats", "linkedin"]);
    expect(r.kinds.map((k) => k.name)).toEqual(["Ward nurse", "Other jobs"]);
    expect(r.test).toEqual({ read: 2, good: 1 });
    expect((await report(1)).counts).toMatchObject({ found: 1, opened: 2, good: 1 });
    expect((await report(5)).counts.found).toBe(0);
  });

  it("tells once what didn't work", async () => {
    const run = (at: string, status: string, metrics: object, error: string | null = null) =>
      db.query("INSERT INTO automation_runs (workflow_name, trigger_type, workflow_id, status, started_at, metrics, error_message) VALUES ('x', 'schedule', 'visit', $1, $2, $3, $4)", [status, at, JSON.stringify(metrics), error]);
    await run("2026-12-26T08:00:00Z", "success", { visit: { problems: ["LinkedIn paused."] } });
    await run("2026-12-26T09:00:00Z", "success", { visit: { problems: ["LinkedIn paused."] } });
    await run("2026-12-26T10:00:00Z", "failed", {}, "fetch failed");
    await run("2026-12-25T10:00:00Z", "success", { visit: { problems: ["Yesterday's."] } });
    expect((await report()).problems).toEqual(["LinkedIn paused.", "Shortlisted couldn't reach the internet. Check your connection and try again."]);
  });
});

describe("the jobs that didn't make it", () => {
  it("lists them best first, with the reason, and knows which are on the list", async () => {
    const claimed_at = "2026-12-26T09:00:00Z";
    await add({ claimed_at, status: "no", score: 30 });
    const added = await add({ claimed_at, status: "no", score: 55, reason: "The level isn't quite yours" });
    await add({ claimed_at, status: "closed" });
    await add({ claimed_at, status: "good", score: 90 });
    await add({ claimed_at: "2026-12-25T09:00:00Z", status: "no", score: 50 });
    await db.query("INSERT INTO jobs (job_id, job_title, job_state, is_active) VALUES ($1, 'Nurse', 'new', true)", [added]);
    const { rows, total } = await list("left_out");
    expect(total).toBe(3);
    expect(rows.map((r) => [r.score, r.note, r.onList])).toEqual([
      [55, "The level isn't quite yours", true],
      [30, "Not close enough to what you want", false],
      [null, "Closed already", false],
    ]);
  });

  it("lists what was found that day and never opened, 20 at a time", async () => {
    const found_at = "2026-12-26T09:00:00Z";
    for (let i = 0; i < LIST_SIZE; i++) await add({ found_at, title_score: 0.5, place_fit: 0.9 });
    await add({ found_at, title_score: 0.9, place_fit: 0.1 });
    await add({ found_at, title_score: 0.8 });
    await add({ found_at });
    const first = await list("waiting");
    expect(first.total).toBe(LIST_SIZE + 3);
    expect(first.rows.slice(0, 3).map((r) => r.note)).toEqual(["Not in a place you can work", "Looks promising", "Could fit"]);
    const second = await list("waiting", 0, LIST_SIZE);
    expect(second.rows.map((r) => r.note)).toEqual(["Could fit", "Could fit", "Not sorted yet"]);
  });
});
