import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFullInitSql } from "@/lib/setup/schema";
import { bootstrapLocalDatabase } from "@/lib/db/local/bootstrap";
import { createLocalFetch } from "@/lib/db/local/rest/localFetch";
import { MOVE_TABLES } from "@/lib/db/move/tables";
import { cleanCompanyName } from "@/lib/company-intel/validators";
import { getPlanView } from "@/lib/plan/service";
import { diffPlans } from "@/lib/plan/diff";
import { planProblems } from "@/lib/plan/validate";
import { startOfTodayIso } from "@/lib/daily-limits";
import { getDayReport, getReportList, REPORT_DAYS, type DayReport } from "@/lib/queue/report";
import { getQueueStatus } from "@/lib/queue/status";
import { DEMO_TIMEZONE } from "./fixture/clock";
import { buildDemoFixture, DEMO_SEED_TABLES } from "./fixture";
import { seedDemoDatabase } from "./seed";

/**
 * Fixture integrity: the demo data seeds into the real, fully migrated schema through the
 * same local REST translator the app uses. Fails when a migration breaks the fixture.
 */

let db: PGlite;
let supabase: SupabaseClient;
const NOW = new Date("2026-12-21T04:00:00Z");
const fixture = buildDemoFixture(NOW);

beforeAll(async () => {
  db = await PGlite.create();
  await bootstrapLocalDatabase(db, getFullInitSql());
  const localFetch = createLocalFetch(async (sql) => (await db.query<Record<string, unknown>>(sql)).rows);
  supabase = createClient("http://shortlisted.local", "local", {
    global: { fetch: localFetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  await seedDemoDatabase(supabase, fixture);
}, 120_000);

afterAll(async () => {
  await db.close();
});

async function count(table: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.${table}`);
  return rows[0].n;
}

describe("demo fixture", () => {
  it("covers only tables the move knows, in foreign-key order", () => {
    const order = MOVE_TABLES.map((t) => t.table);
    const positions = DEMO_SEED_TABLES.map((t) => order.indexOf(t));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("seeds every row", async () => {
    for (const table of DEMO_SEED_TABLES) {
      expect(await count(table), table).toBe(fixture[table].length);
    }
    expect(fixture.jobs.length).toBeGreaterThan(60);
  });

  it("keeps the reference data and replaces the default settings row", async () => {
    expect(await count("linkedin_geo_locations")).toBeGreaterThan(0);
    const { data } = await supabase.from("app_settings").select("setup_completed, llm_api_key").single();
    expect(data).toEqual({ setup_completed: true, llm_api_key: null });
  });

  it("has an approved plan with a suggested change to decide on", async () => {
    const view = await getPlanView(supabase);
    expect(view).toMatchObject({ status: "active", version: 2, resumeChanged: false, history: [{ version: 2, active: true }, { version: 1 }] });
    expect(planProblems(view.plan)).toEqual([]);
    expect(view.interview?.kind).toBe("change");
    expect(view.proposal && planProblems(view.proposal)).toEqual([]);
    expect(diffPlans(view.plan, view.proposal!).map((s) => s.title)).toEqual(["Kinds of work", "What you'd like"]);
    expect(view.proposal!.brief).not.toBe(view.plan.brief);
  });

  it("is idempotent: seeding again gives the same counts", async () => {
    await seedDemoDatabase(supabase, fixture);
    expect(await count("jobs")).toBe(fixture.jobs.length);
    expect(await count("app_settings")).toBe(1);
  });

  it("fills the views the app shows", async () => {
    const topMatches = await supabase
      .from("jobs")
      .select("job_id", { count: "exact", head: true })
      .eq("is_active", true)
      .in("status", ["new", "tailored", "resume_generated"])
      .eq("job_state", "new")
      .not("resume_score", "is", null)
      .or("total_score.gte.50,and(total_score.is.null,resume_score.gte.50)");
    expect(topMatches.count).toBeGreaterThanOrEqual(10);

    const tailored = await supabase
      .from("jobs")
      .select("job_id, customized_resumes(id, resume_link), cover_letters(id)")
      .not("customized_resume_id", "is", null);
    expect(tailored.data?.length).toBe(fixture.customized_resumes.length);
    expect(tailored.data?.every((j) => j.customized_resumes)).toBe(true);

    for (const status of ["applied", "interviewing", "offer", "rejected", "no_response"]) {
      const { count: n } = await supabase.from("jobs").select("job_id", { count: "exact", head: true }).eq("status", status);
      expect(n, status).toBeGreaterThan(0);
    }

    const { data: upcoming } = await supabase
      .from("jobs")
      .select("job_id")
      .in("status", ["applied", "interviewing", "offer"])
      .gte("next_event_at", NOW.toISOString());
    expect(upcoming?.length).toBeGreaterThanOrEqual(2);

    for (const provider of ["linkedin", "careers_future", "remote_ok", "greenhouse", "lever", "ashby"]) {
      const { count: n } = await supabase.from("jobs").select("job_id", { count: "exact", head: true }).eq("provider", provider);
      expect(n, provider).toBeGreaterThan(0);
    }
  });

  it("has jobs in Maybe, and liked jobs with and without a resume", async () => {
    const { data: maybes } = await supabase.from("jobs").select("job_id, maybe_reason").eq("job_state", "maybe").eq("is_active", true);
    expect(maybes!.length).toBeGreaterThanOrEqual(8);
    expect(maybes!.every((job) => job.maybe_reason)).toBe(true);

    const { data: liked } = await supabase.from("jobs").select("customized_resume_id").eq("is_interested", true).eq("status", "new").eq("job_state", "new").eq("is_active", true);
    expect(liked!.filter((job) => job.customized_resume_id).length).toBeGreaterThanOrEqual(2);
    expect(liked!.filter((job) => !job.customized_resume_id).length).toBeGreaterThanOrEqual(2);
  });

  it("fills the status line, without asking for an AI key", async () => {
    const status = await getQueueStatus(supabase, { now: NOW, sample: true });
    expect(status.waiting).toBeGreaterThanOrEqual(5);
    expect(status.goodToday).toBeGreaterThanOrEqual(3);
    expect(status.next.kind).toBe("hourly");
    expect(status.problem).toBeNull();
  });

  it("has a report for every day, and it agrees with the run history", async () => {
    const kinds = fixture.search_plans[1].plan as { directions: { id: string; name: string }[] };
    const reports: DayReport[] = [];
    for (let back = 0; back < REPORT_DAYS; back++) {
      const report = await getDayReport(supabase, { back, timezone: DEMO_TIMEZONE, kinds: kinds.directions, now: NOW });
      expect(report.counts.found, report.day).toBeGreaterThan(5);
      expect(report.counts.good + report.counts.maybe, report.day).toBeGreaterThan(0);
      expect(report.counts.no, report.day).toBeGreaterThan(0);
      reports.push(report);
    }
    expect(reports.some((r) => r.problems.length > 0)).toBe(true);
    expect(reports.some((r) => r.test.read > 0)).toBe(true);

    const sum = (key: "found" | "good" | "maybe") => reports.reduce((n, r) => n + r.counts[key], 0);
    const visits = fixture.automation_runs.filter((r) => r.workflow_id === "visit").map((r) => (r.metrics as { visit: Record<string, number> }).visit);
    for (const key of ["found", "good", "maybe"] as const) expect(visits.reduce((n, v) => n + v[key], 0), key).toBe(sum(key));

    for (const list of ["left_out", "waiting"] as const) {
      expect((await getReportList(supabase, { list, back: 1, offset: 0, timezone: DEMO_TIMEZONE, now: NOW })).total, list).toBeGreaterThan(3);
    }
  });

  it("has good jobs today even when it is filled just after midnight", () => {
    const midnight = new Date("2026-12-20T16:03:00Z"); // 00:03 in Singapore
    const { job_queue, jobs, automation_runs } = buildDemoFixture(midnight);
    const today = startOfTodayIso(DEMO_TIMEZONE, midnight);
    expect(job_queue.filter((r) => r.status === "good" && String(r.claimed_at) >= today).length).toBeGreaterThanOrEqual(3);
    const times = [...job_queue.flatMap((r) => [r.found_at, r.claimed_at]), ...jobs.map((j) => j.scraped_at), ...automation_runs.map((r) => r.completed_at)];
    expect(times.filter((t) => t && String(t) > midnight.toISOString())).toEqual([]);
  });

  it("has company intel for every hero company under the key company-intel looks up", async () => {
    const { data: jobs } = await supabase.from("jobs").select("company").like("job_id", "demo-%").not("job_id", "like", "demo-f-%");
    const keys = new Set((jobs ?? []).map((j) => cleanCompanyName(j.company).toLowerCase()));
    const { data: profiles } = await supabase.from("company_profiles").select("company_name");
    const stored = new Set((profiles ?? []).map((p) => p.company_name));
    for (const key of keys) expect(stored.has(key), key).toBe(true);
  });

  it("uses only fictional contact details", () => {
    const text = JSON.stringify(fixture);
    const emails = text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [];
    expect(emails.every((e) => e.endsWith("@example.com"))).toBe(true);
  });
});
