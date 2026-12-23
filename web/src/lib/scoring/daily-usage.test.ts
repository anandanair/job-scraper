import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bootstrapLocalDatabase } from "@/lib/db/local/bootstrap";
import { createLocalFetch } from "@/lib/db/local/rest/localFetch";
import { saveWithPassReason } from "@/lib/jobs/pass-reason";
import { getFullInitSql } from "@/lib/setup/schema";
import { JOB_SIGHTINGS_SQL } from "@/lib/setup/sql/job-sightings";
import { spotCheckAllowance } from "@/lib/sightings/spot-check-run";
import { scoredToday, spotChecksToday } from "./daily-usage";

/** Daily counts and pass reasons on a real PGlite database, before and after the job_sightings update. */
let db: PGlite;
let supabase: SupabaseClient;
const limit = (daily_jobs: number) => ({ max_jobs_per_search: { daily_jobs } });

const connect = () => {
  const fetch = createLocalFetch(async (sql) => (await db.query<Record<string, unknown>>(sql)).rows);
  supabase = createClient("http://shortlisted.local", "local", {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
};

/** Saves job a the way PATCH /api/jobs/[job_id] does. */
const save = (updates: Record<string, unknown>) =>
  saveWithPassReason(updates, async (u) => {
    const { data, error } = await supabase.from("jobs").update(u).eq("job_id", "a").select().single();
    if (error) throw new Error(error.message);
    return data;
  });

beforeAll(async () => {
  db = await PGlite.create();
  await bootstrapLocalDatabase(db, getFullInitSql());
  await db.exec(`
    DROP TABLE job_sightings CASCADE;
    DROP TABLE search_stats_daily CASCADE;
    ALTER TABLE jobs DROP COLUMN pass_reason, DROP COLUMN rescued_by;
    INSERT INTO jobs (job_id, company, job_title, scored_at) VALUES
      ('a', 'Acme', 'Nurse', now()), ('good', 'Beta', 'Nurse', now()), ('old', 'Beta', 'Nurse', now() - interval '3 days');
  `);
  connect();
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("before the database update", () => {
  it("still counts scored jobs, and leaves spot checks out", async () => {
    expect(await scoredToday(supabase, "UTC")).toEqual({ count: 2, error: null });
    expect(await spotChecksToday(supabase, "UTC")).toBeNull();
    expect(await spotCheckAllowance(supabase, limit(20))).toBe("no_record");
  });

  it("saves Keep, Undo and Pass", async () => {
    expect(await save({ is_interested: true, pass_reason: null })).toMatchObject({ is_interested: true });
    expect(await save({ is_interested: null, pass_reason: null })).toMatchObject({ is_interested: null });
    expect(await save({ is_interested: false })).toMatchObject({ is_interested: false });
    await expect(save({ pass_reason: "salary" })).rejects.toThrow(/database update/);
  });
});

describe("after the database update", () => {
  beforeAll(async () => {
    await db.exec(JOB_SIGHTINGS_SQL);
    // "bad" was found by two searches; "good" was rescued, so it is a job too.
    await db.exec(`
      INSERT INTO job_sightings (listing_id, source, query, stage, skip_reason, checked_by, check_score, checked_at) VALUES
        ('bad', 'linkedin', 'nurse', 'skipped', 'seniority', 'spot_check', 20, now()),
        ('bad', 'linkedin', 'ward nurse', 'skipped', 'seniority', 'spot_check', 20, now()),
        ('good', 'linkedin', 'nurse', 'skipped', 'seniority', 'spot_check', 70, now()),
        ('mine', 'linkedin', 'nurse', 'skipped', 'seniority', 'manual_check', 30, now()),
        ('older', 'linkedin', 'nurse', 'skipped', 'seniority', 'spot_check', 10, now() - interval '3 days');
    `);
    connect();
  });

  it("saves pass reasons", async () => {
    expect(await save({ pass_reason: "salary" })).toMatchObject({ pass_reason: "salary" });
  });

  it("counts each checked listing once, and rescued ones as jobs", async () => {
    expect(await scoredToday(supabase, "UTC")).toEqual({ count: 4, error: null });
    expect(await spotChecksToday(supabase, "UTC")).toBe(2);
  });

  it("allows what's left of the quarter and of the limit", async () => {
    expect(await spotCheckAllowance(supabase, limit(20))).toBe(3);
    expect(await spotCheckAllowance(supabase, limit(8))).toBe("daily_checks");
    expect(await spotCheckAllowance(supabase, limit(4))).toBe("daily_limit");
  });
});
