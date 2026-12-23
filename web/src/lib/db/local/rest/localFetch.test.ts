import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runPendingMigrations } from "@/lib/setup/runMigrations";
import { getFullInitSql } from "@/lib/setup/schema";
import { bootstrapLocalDatabase } from "../bootstrap";
import { createLocalFetch } from "./localFetch";
import { SightingRecorder } from "@/lib/sightings/recorder";

/**
 * Contract tests: the real supabase-js query builder, through the local fetch translator,
 * against PGlite with the real schema. One case per query pattern Shortlisted uses.
 */

let db: PGlite;
let supabase: SupabaseClient;

const ACTIVE = ["new", "saved"];

beforeAll(async () => {
  db = await PGlite.create();
  await bootstrapLocalDatabase(db, getFullInitSql());
  const localFetch = createLocalFetch(async (sql) => (await db.query<Record<string, unknown>>(sql)).rows);
  supabase = createClient("http://shortlisted.local", "local", {
    global: { fetch: localFetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  await db.exec(`
    INSERT INTO customized_resumes (id, name, email, resume_link)
      VALUES ('11111111-1111-1111-1111-111111111111', 'Ann', 'ann@example.com', 'https://r/1');
    INSERT INTO jobs (job_id, company, job_title, status, job_state, is_active, resume_score, total_score, dream_score, is_interested, customized_resume_id, scraped_at, provider)
    VALUES
      ('j1', 'Acme', 'Frontend Engineer', 'new', 'new', true, 90, 88, 70, true, '11111111-1111-1111-1111-111111111111', '2026-12-01T10:00:00Z', 'linkedin'),
      ('j2', 'Beta, Inc', 'Backend Engineer', 'new', 'new', true, 60, NULL, NULL, NULL, NULL, '2026-12-02T10:00:00Z', 'linkedin'),
      ('j3', 'Gamma', 'Data Analyst', 'saved', 'new', true, 40, 45, NULL, false, NULL, '2026-12-03T10:00:00Z', 'careers_future'),
      ('j4', 'Delta', 'Designer', 'applied', 'new', true, NULL, NULL, NULL, NULL, NULL, '2026-12-04T10:00:00Z', 'linkedin');
    INSERT INTO cover_letters (job_id, content) VALUES ('j1', 'Dear Acme');
  `);
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("select", () => {
  it("embeds a many-to-one row as an object and a unique FK as an object", async () => {
    const { data, error } = await supabase
      .from("jobs")
      .select("*, customized_resumes(id, resume_link), cover_letters(id, updated_at)")
      .eq("job_id", "j1")
      .single();
    expect(error).toBeNull();
    expect(data.customized_resumes).toEqual({ id: "11111111-1111-1111-1111-111111111111", resume_link: "https://r/1" });
    expect(data.cover_letters).toMatchObject({ id: expect.any(String) });
    expect(typeof data.cover_letters.updated_at).toBe("string");
    expect(data.company).toBe("Acme");
  });

  it("returns null embeds when nothing is linked", async () => {
    const { data } = await supabase
      .from("jobs")
      .select("*, customized_resumes(id, resume_link), cover_letters(id, updated_at)")
      .eq("job_id", "j2")
      .single();
    expect(data!.customized_resumes).toBeNull();
    expect(data!.cover_letters).toBeNull();
  });

  it("serializes timestamps like PostgREST", async () => {
    const { data } = await supabase.from("jobs").select("scraped_at").eq("job_id", "j1").single();
    expect(data!.scraped_at).toBe("2026-12-01T10:00:00+00:00");
  });

  it("handles or() with nested and(), in(), not is null, order nullslast, range and count", async () => {
    const { data, count, error } = await supabase
      .from("jobs")
      .select("job_id, total_score, resume_score", { count: "exact" })
      .eq("is_active", true)
      .in("status", ACTIVE)
      .not("resume_score", "is", null)
      .or("is_interested.is.null,is_interested.eq.true")
      .or("total_score.gte.50,and(total_score.is.null,resume_score.gte.50)")
      .order("total_score", { ascending: false, nullsFirst: false })
      .range(0, 9);
    expect(error).toBeNull();
    expect(data!.map((r) => r.job_id)).toEqual(["j1", "j2"]);
    expect(count).toBe(2);
  });

  it("handles ilike inside or() and values with commas in in()", async () => {
    const term = "engineer";
    const { data } = await supabase
      .from("jobs")
      .select("job_id")
      .or(`job_title.ilike.%${term}%,company.ilike.%${term}%`)
      .order("job_id", { ascending: true });
    expect(data!.map((r) => r.job_id)).toEqual(["j1", "j2"]);

    const byCompany = await supabase.from("jobs").select("job_id").in("company", ["Beta, Inc", "Gamma"]);
    expect(byCompany.data!.map((r) => r.job_id).sort()).toEqual(["j2", "j3"]);
  });

  it("supports head counts", async () => {
    const { count, data, error } = await supabase
      .from("jobs")
      .select("job_id", { count: "exact", head: true })
      .gte("scraped_at", "2026-12-02T00:00:00Z");
    expect(error).toBeNull();
    expect(data).toBeNull();
    expect(count).toBe(3);
  });

  it("pages with range and keeps the total count", async () => {
    const { data, count } = await supabase
      .from("jobs")
      .select("job_id", { count: "exact" })
      .order("scraped_at", { ascending: false })
      .range(1, 2);
    expect(data!.map((r) => r.job_id)).toEqual(["j3", "j2"]);
    expect(count).toBe(4);
  });

  it("single() errors with PGRST116 on zero rows; maybeSingle() returns null", async () => {
    const single = await supabase.from("jobs").select("*").eq("job_id", "nope").single();
    expect(single.error?.code).toBe("PGRST116");
    expect(single.data).toBeNull();

    const maybe = await supabase.from("jobs").select("*").eq("job_id", "nope").maybeSingle();
    expect(maybe.error).toBeNull();
    expect(maybe.data).toBeNull();

    const many = await supabase.from("jobs").select("job_id").maybeSingle();
    expect(many.error?.code).toBe("PGRST116");
  });

  it("reports unknown tables with PGRST205 and unknown columns with 42703", async () => {
    const table = await supabase.from("not_a_table").select("*").limit(1);
    expect(table.error?.code).toBe("PGRST205");
    const column = await supabase.from("jobs").select("not_a_column").limit(1);
    expect(column.error?.code).toBe("42703");
  });

  it("returns jsonb and arrays as JSON", async () => {
    await supabase.from("app_settings").insert({ linkedin_search_queries: ["A", "B"] });
    const { data } = await supabase
      .from("app_settings")
      .select("linkedin_search_queries, setup_completed")
      .order("updated_at", { ascending: false })
      .limit(1)
      .single();
    expect(data!.linkedin_search_queries).toEqual(["A", "B"]);
    expect(data!.setup_completed).toBe(false);
  });
});

describe("mutations", () => {
  it("insert without select returns no data; with select returns rows", async () => {
    const plain = await supabase.from("automation_runs").insert({
      workflow_name: "Scrape",
      workflow_id: "scrape_jobs",
      status: "running",
      trigger_type: "local_web",
    });
    expect(plain.error).toBeNull();
    expect(plain.data).toBeNull();
    expect(plain.status).toBe(201);

    const { data, error } = await supabase
      .from("automation_runs")
      .insert({ workflow_name: "Score", workflow_id: "score_jobs", status: "running", trigger_type: "local_web", metrics: { progress: { done: 1 } } })
      .select("id, metrics")
      .single();
    expect(error).toBeNull();
    expect(data!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(data!.metrics).toEqual({ progress: { done: 1 } });
  });

  it("bulk upsert with ignoreDuplicates skips existing rows", async () => {
    const { error } = await supabase
      .from("jobs")
      .upsert(
        [
          { job_id: "j1", company: "Changed", job_title: "X" },
          { job_id: "j9", company: "New Co", job_title: "Y" },
        ],
        { onConflict: "job_id", ignoreDuplicates: true }
      );
    expect(error).toBeNull();
    const { data } = await supabase.from("jobs").select("job_id, company").in("job_id", ["j1", "j9"]).order("job_id");
    expect(data).toEqual([
      { job_id: "j1", company: "Acme" },
      { job_id: "j9", company: "New Co" },
    ]);
  });

  it("upsert merges on conflict and returns the row", async () => {
    const { data, error } = await supabase
      .from("linkedin_geo_locations")
      .upsert({ name: "Singapore", country: "Singapore", geo_id: "102454443" }, { onConflict: "geo_id" })
      .select()
      .single();
    expect(error).toBeNull();
    const again = await supabase
      .from("linkedin_geo_locations")
      .upsert({ name: "Singapore City", country: "Singapore", geo_id: "102454443" }, { onConflict: "geo_id" })
      .select()
      .single();
    expect(again.data!.id).toBe(data!.id);
    expect(again.data!.name).toBe("Singapore City");
  });

  it("update with filters, then select", async () => {
    const { data, error } = await supabase
      .from("jobs")
      .update({ status: "applied", application_date: "2026-12-10T08:00:00Z", application_steps: [{ id: "s1", type: "applied" }] })
      .eq("job_id", "j2")
      .select()
      .single();
    expect(error).toBeNull();
    expect(data!.status).toBe("applied");
    expect(data!.application_steps).toEqual([{ id: "s1", type: "applied" }]);
  });

  it("update without select returns 204 and no data", async () => {
    const res = await supabase.from("jobs").update({ notes: "hello" }).eq("job_id", "j3");
    expect(res.error).toBeNull();
    expect(res.status).toBe(204);
    expect(res.data).toBeNull();
  });

  it("rejects unknown payload columns", async () => {
    const res = await supabase.from("jobs").update({ not_a_column: 1 }).eq("job_id", "j3");
    expect(res.error?.code).toBe("PGRST204");
  });

  it("maps unique violations to 23505", async () => {
    const res = await supabase.from("jobs").insert({ job_id: "j1", company: "Dup", job_title: "Dup" });
    expect(res.error?.code).toBe("23505");
    expect(res.status).toBe(409);
  });

  it("delete with in() and returning rows", async () => {
    const { data, error } = await supabase.from("jobs").delete().in("job_id", ["j9"]).select("job_id");
    expect(error).toBeNull();
    expect(data).toEqual([{ job_id: "j9" }]);
  });

  it("text[] columns round-trip from JSON arrays", async () => {
    const { data, error } = await supabase
      .from("customized_resumes")
      .insert({ name: "Bo", email: "bo@example.com", skills: ["TS", "SQL, Postgres"] })
      .select("skills")
      .single();
    expect(error).toBeNull();
    expect(data!.skills).toEqual(["TS", "SQL, Postgres"]);
  });

  it("keeps quotes, backslashes and unicode intact", async () => {
    const tricky = `O'Brien \\ "quoted" — ✓ ${"\n"}line`;
    await supabase.from("jobs").update({ notes: tricky }).eq("job_id", "j3");
    const { data } = await supabase.from("jobs").select("notes").eq("notes", tricky).single();
    expect(data!.notes).toBe(tricky);
  });
});

describe("rpc", () => {
  it("calls scalar json functions with named args", async () => {
    const { data, error } = await supabase.rpc("get_dashboard_stats", {
      p_today_start: "2026-12-01T00:00:00Z",
      p_today_end: "2026-12-31T00:00:00Z",
    });
    expect(error).toBeNull();
    expect(data).toBeTypeOf("object");
  });

  it("detects the migration booster and runs migrations through it", async () => {
    const booster = await supabase.rpc("has_migration_booster");
    expect(booster.data).toBe(true);

    const result = await runPendingMigrations(supabase, true);
    expect(result).toMatchObject({ ok: true, remaining: 0 });

    const exec = await supabase.rpc("exec_migration", {
      p_version: "test_local_rpc",
      sql_query: "ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS test_local_col text",
    });
    expect(exec.error).toBeNull();
    // The schema cache refreshes after a migration, so the new column is usable right away.
    const col = await supabase.from("jobs").select("test_local_col").limit(1);
    expect(col.error).toBeNull();
  });

  it("returns PGRST202 for unknown functions", async () => {
    const res = await supabase.rpc("not_a_function");
    expect(res.error?.code).toBe("PGRST202");
  });
});

describe("job_sightings (search funnel)", () => {
  const runId = "22222222-2222-4222-8222-222222222222";

  it("writes sightings with a composite on_conflict upsert and reads the run funnel", async () => {
    const recorder = new SightingRecorder("fp1");
    recorder.saved({ listingId: "j1", source: "linkedin", query: "frontend engineer", title: "Frontend Engineer" });
    recorder.skip({ listingId: "s1", source: "linkedin", query: "frontend engineer", title: "Intern" }, "seniority");
    expect(await recorder.flush(supabase, runId)).toEqual({ inserted: 2, updated: 0 });

    // Same run again: repeats are ignored, nothing duplicated.
    const again = new SightingRecorder("fp1");
    again.saved({ listingId: "j1", source: "linkedin", query: "frontend engineer" });
    expect(await again.flush(supabase, runId)).toEqual({ inserted: 0, updated: 0 });

    // New settings: the old skip is judged again and updated in place.
    const rejudged = new SightingRecorder("fp2");
    rejudged.skip({ listingId: "s1", source: "linkedin", query: "frontend engineer" }, "low_title_match");
    expect(await rejudged.flush(supabase, runId)).toEqual({ inserted: 0, updated: 1 });

    const { data: rows } = await supabase.from("job_sightings").select("listing_id, skip_reason, settings_fp").order("listing_id");
    expect(rows).toEqual([
      { listing_id: "j1", skip_reason: null, settings_fp: "fp1" },
      { listing_id: "s1", skip_reason: "low_title_match", settings_fp: "fp2" },
    ]);

    const funnel = await supabase.rpc("get_run_funnel", { p_run_id: runId });
    expect(funnel.error).toBeNull();
    expect(funnel.data.sources[0]).toMatchObject({ source: "linkedin", seen: 2, saved: 1, skipped: 1, good: 1 });
    const perf = await supabase.rpc("get_search_performance", { p_days: 30 });
    expect(perf.error).toBeNull();
    expect(perf.data.searches[0]).toMatchObject({ query: "frontend engineer", seen: 2, good: 1 });
  });
});
