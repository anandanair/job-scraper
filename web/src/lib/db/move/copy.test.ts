import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFullInitSql } from "@/lib/setup/schema";
import { bootstrapLocalDatabase } from "../local/bootstrap";
import { createLocalFetch } from "../local/rest/localFetch";
import { copyAllData, countRows, MoveError } from "./copy";
import { EXCLUDED_FROM_MOVE, MOVE_TABLES } from "./tables";

/**
 * The copy engine against two real databases (PGlite + the real schema), each reached through
 * supabase-js and the local translator, the same way the app reaches either side of a move.
 */

let sourceDb: PGlite;
let destDb: PGlite;
let source: SupabaseClient;
let dest: SupabaseClient;

function clientFor(db: PGlite, failWhen?: (url: string, init?: RequestInit) => boolean): SupabaseClient {
  const localFetch = createLocalFetch(async (sql) => (await db.query<Record<string, unknown>>(sql)).rows);
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (failWhen?.(url, init)) {
      return new Response(JSON.stringify({ message: "simulated failure", code: "XX000" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      });
    }
    return localFetch(input, init);
  };
  return createClient("http://shortlisted.local", "local", {
    global: { fetch: fetchImpl },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const RESUME_ID = "11111111-1111-1111-1111-111111111111";
const LIBRARY_ID = "22222222-2222-2222-2222-222222222222";

beforeAll(async () => {
  sourceDb = await PGlite.create();
  destDb = await PGlite.create();
  await bootstrapLocalDatabase(sourceDb, getFullInitSql());
  await bootstrapLocalDatabase(destDb, getFullInitSql());
  source = clientFor(sourceDb);
  dest = clientFor(destDb);

  await sourceDb.exec(`
    UPDATE app_settings SET schedule_hour = 7;
    INSERT INTO base_resume (resume_data) VALUES ('{"name":"Ann","skills":["ts","sql"]}');
    INSERT INTO customized_resumes (id, name, email, resume_link, created_at)
      VALUES ('${RESUME_ID}', 'Ann', 'ann@example.com', 'https://r/1', '2026-01-02T03:04:05Z');
    INSERT INTO jobs (job_id, company, job_title, status, job_state, is_active, customized_resume_id, scraped_at, provider)
    SELECT 'j' || n, 'Company ' || n, 'Role ' || n, 'new', 'new', true,
           CASE WHEN n = 1 THEN '${RESUME_ID}'::uuid END, '2026-12-01T10:00:00Z', 'linkedin'
    FROM generate_series(1, 7) AS n;
    INSERT INTO answer_library (id, question, answer, source_job_id)
      VALUES ('${LIBRARY_ID}', 'Why us?', 'Because', 'j1');
    INSERT INTO cover_letters (job_id, content) VALUES ('j1', 'Dear Company 1'), ('j2', 'Dear Company 2');
    INSERT INTO job_screening_questions (job_id, question, library_id) VALUES ('j1', 'Why us?', '${LIBRARY_ID}');
    INSERT INTO job_interview_prep (job_id, technical_questions) VALUES ('j1', '[{"q":"Explain joins"}]');
    INSERT INTO company_profiles (company_name) VALUES ('Company 1');
    INSERT INTO automation_runs (workflow_name, workflow_id, status, trigger_type)
      VALUES ('Scrape', 'scrape', 'success', 'schedule');
  `);
}, 120_000);

afterAll(async () => {
  await sourceDb.close();
  await destDb.close();
});

describe("MOVE_TABLES", () => {
  it("lists every public table except the excluded ones", async () => {
    const { rows } = await sourceDb.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    );
    const all = rows.map((r) => r.table_name).filter((t) => !EXCLUDED_FROM_MOVE.includes(t));
    expect(MOVE_TABLES.map((t) => t.table).sort()).toEqual(all.sort());
  });
});

describe("copyAllData", () => {
  it("replaces the destination with the source, keeping links and timestamps", async () => {
    await destDb.exec(`
      INSERT INTO jobs (job_id, company, job_title, status, job_state, is_active, provider)
        VALUES ('old-1', 'Old', 'Old role', 'new', 'new', true, 'linkedin');
      INSERT INTO cover_letters (job_id, content) VALUES ('old-1', 'stale');
    `);

    const phases = new Set<string>();
    // Small pages and batches so paging and batching are exercised.
    const counts = await copyAllData(source, dest, {
      pageSize: 3,
      batchRows: 2,
      onProgress: (p) => phases.add(p.phase),
    });

    expect(counts).toEqual(await countRows(source));
    expect(counts.jobs).toBe(7);
    expect([...phases]).toEqual(["clearing", "copying", "verifying"]);

    const old = await destDb.query(`SELECT 1 FROM jobs WHERE job_id = 'old-1'`);
    expect(old.rows).toHaveLength(0);

    const job = await destDb.query<{ customized_resume_id: string }>(
      `SELECT customized_resume_id FROM jobs WHERE job_id = 'j1'`
    );
    expect(job.rows[0].customized_resume_id).toBe(RESUME_ID);

    const question = await destDb.query<{ library_id: string }>(`SELECT library_id FROM job_screening_questions`);
    expect(question.rows[0].library_id).toBe(LIBRARY_ID);

    const resume = await destDb.query<{ created_at: Date }>(
      `SELECT created_at FROM customized_resumes WHERE id = '${RESUME_ID}'`
    );
    expect(new Date(resume.rows[0].created_at).toISOString()).toBe("2026-01-02T03:04:05.000Z");

    const base = await destDb.query<{ resume_data: { skills: string[] } }>(`SELECT resume_data FROM base_resume`);
    expect(base.rows[0].resume_data.skills).toEqual(["ts", "sql"]);

    const settings = await destDb.query<{ schedule_hour: number }>(`SELECT schedule_hour FROM app_settings`);
    expect(settings.rows).toEqual([{ schedule_hour: 7 }]);
  }, 60_000);

  it("clears the moved-to-local marker when asked (moving back to Supabase)", async () => {
    await sourceDb.exec(`UPDATE app_settings SET data_moved_to_local_at = '2026-12-01T00:00:00Z'`);
    try {
      await copyAllData(source, dest, { clearMovedMarker: true });
      const { rows } = await destDb.query<{ data_moved_to_local_at: unknown }>(
        `SELECT data_moved_to_local_at FROM app_settings`
      );
      expect(rows).toEqual([{ data_moved_to_local_at: null }]);
    } finally {
      await sourceDb.exec(`UPDATE app_settings SET data_moved_to_local_at = NULL`);
    }
  }, 60_000);

  it("leaves out source columns the destination doesn't have, and reports them", async () => {
    await sourceDb.exec(`
      ALTER TABLE app_settings ADD COLUMN application_profile jsonb;
      UPDATE app_settings SET application_profile = '{"phone":"123"}';
      ALTER TABLE jobs ADD COLUMN extra_note text;
    `);
    try {
      const skipped: string[] = [];
      // A fresh client, so its schema cache sees the new columns.
      const counts = await copyAllData(clientFor(sourceDb), dest, {
        onSkippedColumn: (table, column) => skipped.push(`${table}.${column}`),
      });
      expect(skipped).toEqual(["app_settings.application_profile", "jobs.extra_note"]);
      expect(counts.jobs).toBe(7);
      const settings = await destDb.query<{ schedule_hour: number }>(`SELECT schedule_hour FROM app_settings`);
      expect(settings.rows).toEqual([{ schedule_hour: 7 }]);
    } finally {
      await sourceDb.exec(`
        ALTER TABLE app_settings DROP COLUMN application_profile;
        ALTER TABLE jobs DROP COLUMN extra_note;
      `);
    }
  }, 60_000);

  it("throws and leaves the source untouched when the destination fails", async () => {
    const before = await countRows(source);
    const failing = clientFor(
      destDb,
      (url, init) => init?.method === "POST" && url.includes("/rest/v1/cover_letters")
    );
    await expect(copyAllData(source, failing)).rejects.toBeInstanceOf(MoveError);
    expect(await countRows(source)).toEqual(before);

    // A retry replaces the partial copy.
    expect(await copyAllData(source, dest)).toEqual(before);
  }, 60_000);
});
