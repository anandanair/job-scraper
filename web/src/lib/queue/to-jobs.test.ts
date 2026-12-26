import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobScore, Verdict } from "@/lib/scoring/from-answers";
import type { ScrapedJob } from "@/lib/scraper/types";
import { openTestDb } from "./test-db";
import { clearOldMaybes, listUnscored, saveCheckedJob, saveScore } from "./to-jobs";

let db: PGlite;
let supabase: SupabaseClient;
vi.mock("@/utils/supabase/server", () => ({ createSupabaseServerClient: async () => supabase, createSupabaseStaticClient: () => supabase, isSupabaseConfigured: () => true }));

const post = (id: string): ScrapedJob => ({ job_id: id, company: "Clinic", job_title: "Nurse", level: null, location: "Leeds", description: "Care", provider: "linkedin" });
const score = (verdict: Verdict, total = 80): JobScore => ({
  verdict,
  reason: verdict === "maybe" ? "May break: Night shifts" : null,
  resume_score: total,
  dream_score: total,
  total_score: total,
  score_breakdown: { scored_by: "sorter", matched_skills: [], skill_gaps: [] },
});
const job = async (id = "1") => (await db.query<Record<string, unknown>>("SELECT * FROM jobs WHERE job_id = $1", [id])).rows[0];

beforeAll(async () => {
  ({ db, supabase } = await openTestDb());
}, 60_000);
beforeEach(() => db.exec("DELETE FROM jobs"));
afterAll(() => db.close());

describe("saving checked jobs", () => {
  it("puts good jobs on the list, close ones in Maybe with the reason, and leaves out the rest", async () => {
    await saveCheckedJob(supabase, post("1"), score("good"));
    await saveCheckedJob(supabase, post("2"), score("maybe", 64));
    await saveCheckedJob(supabase, post("3"), score("no", 30));
    expect(await job("1")).toMatchObject({ job_state: "new", total_score: 80, maybe_reason: null, is_active: true });
    expect(await job("2")).toMatchObject({ job_state: "maybe", total_score: 64, maybe_reason: "May break: Night shifts" });
    expect(await job("3")).toBeUndefined();
  });

  it("follows a changed plan only for jobs in Maybe that the user hasn't touched", async () => {
    await saveCheckedJob(supabase, post("1"), score("maybe"));
    await saveCheckedJob(supabase, post("1"), score("good", 90));
    expect(await job()).toMatchObject({ job_state: "new", total_score: 90, maybe_reason: null });
    await saveCheckedJob(supabase, post("1"), score("no", 10)); // on the list now
    expect(await job()).toMatchObject({ job_state: "new", total_score: 90, is_active: true });

    await saveCheckedJob(supabase, post("2"), score("maybe"));
    await db.exec("UPDATE jobs SET is_interested = false WHERE job_id = '2'");
    await saveCheckedJob(supabase, post("2"), score("good", 90));
    expect(await job("2")).toMatchObject({ job_state: "maybe", total_score: 80 });

    await saveCheckedJob(supabase, post("3"), score("maybe"));
    await saveCheckedJob(supabase, post("3"), score("no", 10));
    expect(await job("3")).toMatchObject({ is_active: false });
  });

  it("clears Maybe after two weeks, but not what the user passed on or moved", async () => {
    const found = new Date("2026-12-01T00:00:00Z");
    for (const id of ["1", "2", "3"]) await saveCheckedJob(supabase, post(id), score("maybe"), found);
    await saveCheckedJob(supabase, post("4"), score("good"), found);
    await db.exec("UPDATE jobs SET is_interested = false WHERE job_id = '2'; UPDATE jobs SET job_state = 'new', moved_to_list_at = now() WHERE job_id = '3'");
    await clearOldMaybes(supabase, new Date("2026-12-14T00:00:00Z"));
    expect((await db.query("SELECT 1 FROM jobs WHERE NOT is_active")).rows).toHaveLength(0);
    await clearOldMaybes(supabase, new Date("2026-12-16T00:00:00Z"));
    expect((await db.query("SELECT job_id FROM jobs WHERE NOT is_active")).rows).toEqual([{ job_id: "1" }]);
  });

  it("finds jobs on the list without a score, and scores each only once", async () => {
    await db.exec(`INSERT INTO jobs (job_id, job_title, description, job_state, is_interested, score_attempts, status) VALUES
      ('1', 'a', 'x', 'new', NULL, 0, 'new'), ('2', 'b', 'x', 'new', false, 0, 'new'), ('3', 'c', 'x', 'new', true, 5, 'new'),
      ('4', 'd', NULL, 'new', NULL, 0, 'new'), ('5', 'e', 'x', 'new', NULL, 0, 'applied')`);
    expect((await listUnscored(supabase, 10)).map((j) => j.job_id)).toEqual(["1"]);
    await saveScore(supabase, "1", score("no", 30));
    expect(await job()).toMatchObject({ job_state: "new", total_score: 30 });
    expect(await listUnscored(supabase, 10)).toEqual([]);
  });
});

describe("a job in Maybe", () => {
  it("is in no other list, count or statistic", async () => {
    const q = await import("@/lib/supabase/queries");
    await saveCheckedJob(supabase, post("1"), score("maybe", 95));
    expect(await q.getJobList("matches", {}, 0, 10)).toEqual([]);
    expect(await q.getJobList("interested", {}, 0, 10)).toEqual([]);
    const { maybeCount, ...others } = await q.getJobsTabCounts();
    expect(maybeCount).toBe(1);
    const counts = [others, await q.getDashboardStats("2026-12-26")];
    for (const count of counts) expect(Object.values(count).filter((n) => typeof n === "number" && n > 0), JSON.stringify(count)).toEqual([]);
    const stats = (await db.query<{ s: Record<string, number> }>("SELECT get_dashboard_stats(now() - interval '1 day', now() + interval '1 day') AS s")).rows[0].s;
    expect(Object.values(stats).every((n) => n === 0), JSON.stringify(stats)).toBe(true);
    expect((await q.getHomeSprintData()).sprintJobs).toEqual([]);
  });

  it("moves to the list when the user marks it, applies or tailors a resume, and not when they pass", async () => {
    const { updateJobById } = await import("@/lib/supabase/queries");
    await db.exec("DELETE FROM customized_resumes");
    const resume = (await db.query<{ id: string }>("INSERT INTO customized_resumes (name, email) VALUES ('x', 'x@example.com') RETURNING id")).rows[0].id;
    for (const chosen of [{ is_interested: true }, { status: "applied" }, { customized_resume_id: resume }]) {
      await db.exec("DELETE FROM jobs");
      await saveCheckedJob(supabase, post("1"), score("maybe"));
      expect(await updateJobById("1", chosen)).toMatchObject({ job_state: "new", moved_to_list_at: expect.any(String) });
    }
    await saveCheckedJob(supabase, post("2"), score("maybe"));
    expect(await updateJobById("2", { is_interested: false })).toMatchObject({ job_state: "maybe", moved_to_list_at: null });
  });
});

describe("moving a job", () => {
  it("stays where the user put it, after a visit and a changed plan, and starts no resume", async () => {
    const { moveJobTo } = await import("@/lib/supabase/queries");
    await saveCheckedJob(supabase, post("1"), score("maybe"));
    expect(await moveJobTo("1", "list")).toMatchObject({ job_state: "new", is_interested: null, moved_to_list_at: expect.any(String) });
    await saveCheckedJob(supabase, post("1"), score("no", 10));
    expect(await job("1")).toMatchObject({ job_state: "new", is_active: true, total_score: 80 });

    await saveCheckedJob(supabase, post("2"), score("good"));
    await db.exec("UPDATE jobs SET is_interested = true WHERE job_id = '2'");
    expect(await moveJobTo("2", "maybe")).toMatchObject({ job_state: "maybe", is_interested: null, maybe_reason: "You moved it here" });
    await saveCheckedJob(supabase, post("2"), score("good", 95));
    await saveCheckedJob(supabase, post("2"), score("no", 5));
    expect(await job("2")).toMatchObject({ job_state: "maybe", is_active: true, total_score: 80 });
  });

  it("gives a job moved to Maybe two full weeks, whenever it was found", async () => {
    const { moveJobTo } = await import("@/lib/supabase/queries");
    await saveCheckedJob(supabase, post("1"), score("good"), new Date(Date.now() - 60 * 86_400_000));
    await moveJobTo("1", "maybe");
    await clearOldMaybes(supabase, new Date(Date.now() + 13 * 86_400_000));
    expect(await job()).toMatchObject({ is_active: true });
    await clearOldMaybes(supabase, new Date(Date.now() + 15 * 86_400_000));
    expect(await job()).toMatchObject({ is_active: false });
  });

  it("undoes a move with the reason, the date and the interest it had", async () => {
    const { moveJobTo } = await import("@/lib/supabase/queries");
    await saveCheckedJob(supabase, post("1"), score("maybe"));
    await moveJobTo("1", "list");
    const undone = await moveJobTo("1", "maybe", { maybe_reason: "May break: Night shifts", maybe_since: null, moved_to_list_at: null, is_interested: null });
    expect(undone).toMatchObject({ job_state: "maybe", maybe_reason: "May break: Night shifts", maybe_since: null, moved_to_list_at: null });
  });

  it("leaves a job alone that is closed or applied to", async () => {
    const { moveJobTo } = await import("@/lib/supabase/queries");
    await saveCheckedJob(supabase, post("1"), score("good"));
    await db.exec("UPDATE jobs SET status = 'applied'");
    expect(await moveJobTo("1", "maybe")).toBeNull();
    await db.exec("UPDATE jobs SET status = 'new', is_active = false");
    expect(await moveJobTo("1", "maybe")).toBeNull();
    expect(await moveJobTo("nope", "list")).toBeNull();
  });
});
