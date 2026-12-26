import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { activatePlan } from "@/lib/plan/store";
import { sanitizePlan } from "@/lib/plan/validate";
import { openTestDb } from "@/lib/queue/test-db";
import { decideGithubVisit, workflowFlags, workflowJobForVisit } from "./github-visit";

let db: PGlite;
let supabase: SupabaseClient;
const now = Date.parse("2026-12-26T14:12:00Z");
const settings = (sql: string) => db.exec(`UPDATE app_settings SET ${sql}`);
const plan = (...on: string[]) =>
  sanitizePlan({
    directions: [{ id: "ward", name: "Ward nurse", terms: ["nurse"], remoteTags: [] }],
    sources: ["linkedin", "careers_future", "remote_ok", "ats"].map((id) => ({ id, enabled: on.includes(id) })),
  });
const decide = (byHand = false) => decideGithubVisit(supabase, { byHand, now });

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
}, 60_000);
beforeEach(async () => {
  vi.stubEnv("GITHUB_ACTIONS", "true");
  await db.exec(`DELETE FROM automation_runs; DELETE FROM app_settings; DELETE FROM search_plans;
    INSERT INTO app_settings (id, automation_mode, setup_completed, last_scraped_at) VALUES ('00000000-0000-0000-0000-000000000001', 'github', true, '2026-12-26T13:12:00Z');`);
  await activatePlan(supabase, plan("linkedin", "remote_ok"), "user" as never);
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => db.close());

describe("the hourly run on GitHub", () => {
  it("looks for jobs every hour, however recent the last visit was", async () => {
    expect((await decide()).run).toBe(true);
    await settings("automation_mode = NULL"); // connected before the app kept track of where it runs
    expect((await decide()).run).toBe(true);
  });

  it("leaves it to the computer, or waits to be asked, unless started by hand", async () => {
    for (const mode of ["local", "manual"]) {
      await settings(`automation_mode = '${mode}'`);
      expect((await decide()).run, mode).toBe(false);
      expect((await decide(true)).run, mode).toBe(true);
    }
  });

  it("waits for setup, except when setup itself starts it", async () => {
    await settings("setup_completed = false");
    expect((await decide()).run).toBe(false);
    expect((await decide(true)).run).toBe(true);
  });

  it("stays off after the data moved to a computer, or while the plan waits for approval", async () => {
    await settings("data_moved_to_local_at = now()");
    expect((await decide(true)).run).toBe(false);
    await settings("data_moved_to_local_at = NULL");
    await db.exec("UPDATE search_plans SET status = 'draft'");
    expect((await decide(true)).run).toBe(false);
  });

  it("doesn't start while another visit is going, on any computer", async () => {
    const run = (workflow: string, beat: string) =>
      db.query("INSERT INTO automation_runs (workflow_name, trigger_type, workflow_id, status, started_at, metrics) VALUES ('x', 'schedule', $1, 'running', '2026-12-26T14:00:00Z', $2)", [workflow, JSON.stringify({ heartbeat_at: beat })]);
    await run("customize_resumes", "2026-12-26T14:11:50Z");
    await run("visit", "2026-12-26T14:01:00Z"); // crashed: no sign of life for a while
    expect((await decide()).run).toBe(true);
    await run("visit", "2026-12-26T14:11:50Z");
    expect((await decide()).run).toBe(false);
    expect((await decide(true)).run).toBe(false);
  });

  it("starts exactly one job of the workflow", async () => {
    expect(workflowFlags(await workflowJobForVisit(supabase))).toEqual(["include_linkedin=true", "include_careers_future=false", "include_ats=false", "include_remote_ok=false"]);
    await activatePlan(supabase, plan("remote_ok"), "user" as never);
    expect(workflowFlags(await workflowJobForVisit(supabase))).toEqual(["include_linkedin=false", "include_careers_future=false", "include_ats=false", "include_remote_ok=true"]);
    await db.exec("DELETE FROM search_plans"); // not opened since the update
    expect(await workflowJobForVisit(supabase)).toBe("linkedin");
  });
});
