import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { activatePlan } from "@/lib/plan/store";
import { sanitizePlan } from "@/lib/plan/validate";
import { recordBlock } from "@/lib/scraper/cooldowns";
import { pauseSorter } from "./sorter-pause";
import { getQueueStatus } from "./status";
import { statusParts, type QueueStatusInfo } from "./status-text";
import { openTestDb } from "./test-db";

let db: PGlite;
let supabase: SupabaseClient;
const now = new Date("2026-12-26T14:00:00Z");
const settings = (sql: string) => db.exec(`UPDATE app_settings SET ${sql}`);
const plan = (linkedin = true) =>
  sanitizePlan({
    directions: [{ id: "ward", name: "Ward nurse", terms: ["nurse"], remoteTags: [] }],
    sources: [{ id: "linkedin", enabled: linkedin }, { id: "careers_future", enabled: true }, { id: "remote_ok", enabled: false }, { id: "ats", enabled: false }],
  });

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
}, 60_000);
beforeEach(async () => {
  await db.exec(`DELETE FROM job_queue; DELETE FROM automation_runs; DELETE FROM app_settings; DELETE FROM search_plans; DELETE FROM scraper_cooldowns;
    INSERT INTO app_settings (id, schedule_timezone, automation_mode, last_scraped_at, sorter_api_key, sorter_provider, llm_provider, llm_model)
    VALUES ('00000000-0000-0000-0000-000000000001', 'UTC', 'local', '2026-12-26T13:30:00Z', 'key', 'google', 'gemini', 'gemini');`);
  await activatePlan(supabase, plan(), "user" as never);
});
afterAll(() => db.close());

describe("what waits and what today brought", () => {
  it("counts strong titles in places the person can work, on sites that are on", async () => {
    await db.exec(`INSERT INTO job_queue (source, listing_id, title, status, title_score, place_fit, claimed_at) VALUES
      ('linkedin', '1', 'a', 'waiting', 0.9, 0.9, NULL), ('linkedin', '2', 'a', 'waiting', 0.7, NULL, NULL),
      ('linkedin', '3', 'a', 'waiting', 0.9, 0.1, NULL), ('linkedin', '4', 'a', 'waiting', 0.5, 0.9, NULL),
      ('remote_ok', '5', 'a', 'waiting', 0.9, 0.9, NULL), ('linkedin', '6', 'a', 'waiting', NULL, NULL, NULL),
      ('linkedin', '7', 'a', 'good', 0.9, 0.9, '2026-12-26T09:00:00Z'), ('linkedin', '8', 'a', 'good', 0.9, 0.9, '2026-12-25T23:00:00Z'),
      ('linkedin', '9', 'a', 'maybe', 0.9, 0.9, '2026-12-26T09:00:00Z')`);
    expect(await getQueueStatus(supabase, { now })).toEqual({ waiting: 2, goodToday: 1, next: { kind: "hourly", at: "2026-12-26T14:30:00.000Z" }, problem: null });
    await settings("schedule_timezone = 'Asia/Singapore'"); // its day began at 16:00 UTC yesterday
    expect((await getQueueStatus(supabase, { now })).goodToday).toBe(2);
  });

  it("follows where the search runs", async () => {
    await settings("automation_mode = 'github'");
    expect((await getQueueStatus(supabase, { now })).next).toEqual({ kind: "github" });
    await settings("automation_mode = 'manual'");
    expect((await getQueueStatus(supabase, { now })).next).toEqual({ kind: "manual" });
  });
});

describe("what is wrong", () => {
  const problem = async () => (await getQueueStatus(supabase, { now })).problem;

  it("asks for the plan first", async () => {
    await db.exec("DELETE FROM search_plans; UPDATE app_settings SET sorter_api_key = NULL");
    expect(await problem()).toMatchObject({ kind: "plan" });
  });
  it("says when there is no key that sorts", async () => {
    await settings("sorter_api_key = NULL, llm_api_key = NULL");
    expect(await problem()).toMatchObject({ kind: "sorter", href: "/settings?tab=ai" });
  });
  it("says when the AI's limit is used up, until when", async () => {
    await pauseSorter(supabase, "google", new Date("2026-12-27T08:00:00Z"), now);
    expect(await problem()).toMatchObject({ kind: "limit", until: "2026-12-27T08:00:00.000Z" });
  });
  it("says when the sorter stopped in the last visit, and forgets it after one that worked", async () => {
    const run = (at: string, sorterProblem: string | null) =>
      db.query("INSERT INTO automation_runs (workflow_name, trigger_type, workflow_id, status, started_at, metrics) VALUES ('x', 'schedule', 'visit', 'success', $1, $2)", [at, JSON.stringify({ visit: { sorterProblem } })]);
    await run("2026-12-26T12:00:00Z", "Your key was refused.");
    expect(await problem()).toMatchObject({ kind: "sorter" });
    await run("2026-12-26T13:00:00Z", null);
    expect(await problem()).toBeNull();
  });
  it("says when LinkedIn paused us, only if LinkedIn is used here", async () => {
    await recordBlock(supabase, "linkedin", "throttled", 429, null, now.getTime());
    expect(await problem()).toMatchObject({ kind: "linkedin", until: "2026-12-26T14:30:00.000Z" });
    await settings("automation_mode = 'github'");
    expect(await problem()).toBeNull();
    await settings("automation_mode = 'local'");
    await activatePlan(supabase, plan(false), "user" as never);
    expect(await problem()).toBeNull();
  });
});

describe("the line", () => {
  const status = (more: Partial<QueueStatusInfo> = {}): QueueStatusInfo => ({ waiting: 12, goodToday: 6, next: { kind: "hourly", at: "2026-12-26T14:58:00Z" }, problem: null, ...more });
  const line = (more?: Partial<QueueStatusInfo>, running = false) => statusParts(status(more), { running, now: now.getTime(), timeZone: "UTC" }).join(" · ");

  it("says what waits, what was good and what comes next", () => {
    expect(line()).toBe("12 promising jobs waiting · 6 good matches today · next check around 3 PM");
    expect(line({ waiting: 1, goodToday: 0, next: { kind: "manual" } })).toBe("1 promising job waiting · No good matches today · looks for jobs when you ask");
    expect(line({ next: { kind: "hourly", at: "2026-12-26T09:00:00Z" } })).toContain("next check within the hour");
    expect(line({ next: { kind: "github" } })).toContain("GitHub looks every hour");
    expect(line({}, true)).toContain("looking for jobs now");
  });
  it("says what is wrong instead, and until when", () => {
    const limit = (until: string) => line({ problem: { kind: "limit", text: "your AI's daily limit is used up", until } });
    expect(limit("2026-12-26T16:21:00Z")).toBe("12 promising jobs waiting · 6 good matches today · your AI's daily limit is used up until about 4:20 PM");
    expect(limit("2026-12-27T08:00:00Z")).toContain("until about tomorrow at 8 AM");
  });
});
