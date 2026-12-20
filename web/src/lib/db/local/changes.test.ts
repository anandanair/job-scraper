import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getFullInitSql } from "@/lib/setup/schema";
import { bootstrapLocalDatabase } from "./bootstrap";
import { MAX_CHANGES_PER_READ, parseChangeFilter, readChanges, type ChangeSqlRunner } from "./changes";

let db: PGlite;
let run: ChangeSqlRunner;

beforeAll(async () => {
  db = await PGlite.create();
  await bootstrapLocalDatabase(db, getFullInitSql());
  run = async (sql) => (await db.query<Record<string, unknown>>(sql)).rows;
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("readChanges", () => {
  it("starts at the current cursor, then returns later changes in Realtime's shape", async () => {
    await db.exec(`INSERT INTO jobs (job_id, company, job_title, provider) VALUES ('c0', 'Old', 'Before', 'linkedin')`);
    const start = await readChanges(run, { table: "jobs" });
    expect(start.changes).toEqual([]);
    expect(start.cursor).toBeGreaterThan(0);

    await db.exec(`
      INSERT INTO jobs (job_id, company, job_title, provider) VALUES ('c1', 'Acme', 'Engineer', 'linkedin');
      UPDATE jobs SET resume_score = 77 WHERE job_id = 'c1';
      DELETE FROM jobs WHERE job_id = 'c1';
    `);
    const next = await readChanges(run, { table: "jobs", after: start.cursor });
    expect(next.changes.map((c) => c.eventType)).toEqual(["INSERT", "UPDATE", "DELETE"]);
    expect(next.changes[0].new).toMatchObject({ job_id: "c1", is_active: true });
    expect(next.changes[0].old).toBeNull();
    expect(next.changes[1].old).toMatchObject({ resume_score: null });
    expect(next.changes[1].new).toMatchObject({ resume_score: 77 });
    expect(next.changes[2].new).toBeNull();
    expect(next.cursor).toBeGreaterThan(start.cursor);
    expect(next.more).toBe(false);

    const again = await readChanges(run, { table: "jobs", after: next.cursor });
    expect(again.changes).toEqual([]);
    expect(again.cursor).toBe(next.cursor);
  });

  it("filters automation_runs by workflow_id and moves the cursor past other rows", async () => {
    const { cursor } = await readChanges(run, { table: "automation_runs" });
    await db.exec(`
      INSERT INTO automation_runs (workflow_name, workflow_id, trigger_type, status) VALUES ('Score', 'score-jobs', 'manual', 'running');
      INSERT INTO automation_runs (workflow_name, workflow_id, trigger_type, status) VALUES ('Scrape', 'scrape-jobs', 'manual', 'running');
      INSERT INTO jobs (job_id, company, job_title, provider) VALUES ('c2', 'Beta', 'Analyst', 'linkedin');
    `);
    const res = await readChanges(run, { table: "automation_runs", after: cursor, filter: "workflow_id=eq.score-jobs" });
    expect(res.changes).toHaveLength(1);
    expect(res.changes[0].new).toMatchObject({ workflow_id: "score-jobs", status: "running" });
    const latest = await readChanges(run, { table: "jobs" });
    expect(res.cursor).toBe(latest.cursor);
  });

  it("pages through a large backlog", async () => {
    const { cursor } = await readChanges(run, { table: "jobs" });
    await db.exec(`
      INSERT INTO jobs (job_id, company, job_title, provider)
      SELECT 'bulk-' || g, 'Co', 'Role', 'linkedin' FROM generate_series(1, ${MAX_CHANGES_PER_READ + 20}) g
    `);
    const first = await readChanges(run, { table: "jobs", after: cursor });
    expect(first.changes).toHaveLength(MAX_CHANGES_PER_READ);
    expect(first.more).toBe(true);
    const second = await readChanges(run, { table: "jobs", after: first.cursor });
    expect(second.changes).toHaveLength(20);
    expect(second.more).toBe(false);
  });

  it("restarts from the end when the cursor is past it (log replaced by a restore)", async () => {
    const { cursor } = await readChanges(run, { table: "jobs" });
    const res = await readChanges(run, { table: "jobs", after: cursor + 1000 });
    expect(res.changes).toEqual([]);
    expect(res.cursor).toBe(cursor);
  });

  it("rejects filters the app does not use", () => {
    expect(() => parseChangeFilter("jobs", "workflow_id=eq.x")).toThrow();
    expect(() => parseChangeFilter("automation_runs", "status=neq.done")).toThrow();
    expect(parseChangeFilter("automation_runs", "workflow_id=eq.a,b")).toEqual({ column: "workflow_id", value: "a,b" });
  });
});
