import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { openTestDb } from "@/lib/queue/test-db";
import { alreadyReported, closedJobsCheckDue, tailoringDue } from "./after-visit";

let db: PGlite;
let supabase: SupabaseClient;

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const run = (workflowId: string, startedAt: string, status = "success", metrics: object = {}) =>
  db.query("INSERT INTO automation_runs (workflow_name, trigger_type, workflow_id, status, started_at, metrics) VALUES ('x', 'schedule', $1, $2, $3, $4)", [
    workflowId,
    status,
    startedAt,
    JSON.stringify(metrics),
  ]);
const job = (id: string, interested: boolean) =>
  db.query("INSERT INTO jobs (job_id, job_title, company, is_active, status, is_interested, job_state) VALUES ($1, 'Nurse', 'Clinic', true, 'new', $2, 'new')", [id, interested]);

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
}, 60_000);
beforeEach(async () => {
  await db.exec(`DELETE FROM automation_runs; DELETE FROM jobs; DELETE FROM customized_resumes; DELETE FROM app_settings;
    INSERT INTO app_settings (id, schedule_timezone, jobs_to_customize_per_run) VALUES ('00000000-0000-0000-0000-000000000001', 'UTC', 3);`);
});
afterAll(() => db.close());

describe("checking older jobs", () => {
  it("is due once a day, in the user's time zone", async () => {
    // 01:00 on the 27th in Singapore is still the 26th in UTC.
    const now = new Date("2026-12-26T17:00:00Z");
    await run("job_manager", "2026-12-26T15:00:00Z");
    expect(await closedJobsCheckDue(supabase, "Asia/Singapore", now)).toBe(true);
    expect(await closedJobsCheckDue(supabase, "UTC", now)).toBe(false);
  });
});

describe("tailoring after a visit", () => {
  it("only runs for jobs the user marked as interested", async () => {
    await job("a", false);
    expect(await tailoringDue(supabase)).toBe(false);
    await job("b", true);
    expect(await tailoringDue(supabase)).toBe(true);
  });

  it("stops at the daily limit", async () => {
    await job("b", true);
    await db.exec(`UPDATE app_settings SET max_jobs_per_search = '{"daily_resumes": 1}'; INSERT INTO customized_resumes (name, email) VALUES ('x', 'x@example.com');`);
    expect(await tailoringDue(supabase)).toBe(false);
  });

  it("waits a few hours after it failed", async () => {
    await job("b", true);
    await run("customize_resumes", hoursAgo(1), "warning", { failed_count: 1 });
    expect(await tailoringDue(supabase)).toBe(false);
    await db.exec("DELETE FROM automation_runs");
    await run("customize_resumes", hoursAgo(7), "failed");
    await run("customize_resumes", hoursAgo(1), "success", { failed_count: 0 });
    expect(await tailoringDue(supabase)).toBe(true);
  });
});

describe("a visit that did nothing", () => {
  const now = new Date("2026-12-26T17:00:00Z");
  const told = (problems: string[], startedAt = "2026-12-26T16:00:00Z") => run("visit", startedAt, "success", { visit: { problems } });

  it("is worth storing only for a problem the last visit of today didn't have", async () => {
    expect(await alreadyReported(supabase, [], "UTC", now)).toBe(true);
    expect(await alreadyReported(supabase, ["No key."], "UTC", now)).toBe(false);
    await told(["No key."], "2026-12-25T16:00:00Z");
    expect(await alreadyReported(supabase, ["No key."], "UTC", now)).toBe(false);
    await told(["No key."]);
    expect(await alreadyReported(supabase, ["No key."], "UTC", now)).toBe(true);
    expect(await alreadyReported(supabase, ["No key.", "Blocked."], "UTC", now)).toBe(false);
    // It works again: that is news, and the status line reads it.
    expect(await alreadyReported(supabase, [], "UTC", now)).toBe(false);
  });
});
