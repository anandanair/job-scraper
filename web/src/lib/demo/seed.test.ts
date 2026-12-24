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
