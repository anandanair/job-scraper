import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALL_MIGRATIONS } from "@/lib/setup/migrations";
import { getFullInitSql } from "@/lib/setup/schema";
import { bootstrapLocalDatabase, LOCAL_MIGRATIONS, prepareInitSqlForLocal, pruneChangeLog } from "./bootstrap";

describe("prepareInitSqlForLocal", () => {
  it("drops only CREATE EXTENSION statements", () => {
    const out = prepareInitSqlForLocal(
      `CREATE EXTENSION IF NOT EXISTS "pg_graphql" WITH SCHEMA "graphql";\nCREATE TABLE x (id int);`
    );
    expect(out).not.toMatch(/CREATE EXTENSION/);
    expect(out).toContain("CREATE TABLE x (id int);");
  });
});

it("init.sql records every migration, so a new Supabase project doesn't ask for updates", () => {
  const initSql = getFullInitSql();
  expect(ALL_MIGRATIONS.filter((m) => !initSql.includes(`('${m.id}')`)).map((m) => m.id)).toEqual([]);
});

describe("bootstrapLocalDatabase (real init.sql on PGlite)", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await PGlite.create();
  }, 60_000);

  afterAll(async () => {
    await db.close();
  });

  it("creates the full schema and records every migration", async () => {
    const result = await bootstrapLocalDatabase(db, getFullInitSql());
    expect(result.created).toBe(true);

    const { rows } = await db.query<{ version: string }>("SELECT version FROM public.schema_migrations");
    const versions = new Set(rows.map((r) => r.version));
    for (const m of ALL_MIGRATIONS) expect(versions.has(m.id)).toBe(true);
    for (const m of LOCAL_MIGRATIONS) expect(versions.has(m.id)).toBe(true);
  }, 60_000);

  it("leaves the shared session usable with unqualified names", async () => {
    const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM jobs");
    expect(rows[0].n).toBe(0);
  });

  it("is a no-op the second time", async () => {
    const result = await bootstrapLocalDatabase(db, getFullInitSql());
    expect(result.created).toBe(false);
    expect(result.appliedMigrations).toEqual([]);
  }, 60_000);

  it("logs job and run changes for live updates", async () => {
    await db.exec(`INSERT INTO jobs (job_id, company, job_title) VALUES ('j1', 'Acme', 'Engineer')`);
    await db.exec(`UPDATE jobs SET resume_score = 80 WHERE job_id = 'j1'`);
    const { rows } = await db.query<{ op: string; new_row: Record<string, unknown> }>(
      `SELECT op, new_row FROM change_log WHERE table_name = 'jobs' ORDER BY id`
    );
    expect(rows.map((r) => r.op)).toEqual(["INSERT", "UPDATE"]);
    expect(rows[1].new_row).toMatchObject({ job_id: "j1", resume_score: 80 });
    expect(rows[1].new_row).not.toHaveProperty("description");
    await pruneChangeLog(db);
  });

  it("runs the dashboard and migration functions", async () => {
    const stats = await db.query(
      `SELECT public.get_dashboard_stats(now() - interval '1 day', now()) AS s`
    );
    expect(stats.rows[0]).toHaveProperty("s");
    const booster = await db.query<{ b: boolean }>(`SELECT public.has_migration_booster() AS b`);
    expect(booster.rows[0].b).toBe(true);
  });

  it("can re-run every shared migration (they stay PGlite-compatible)", async () => {
    // Migrations are written to be idempotent; each runs in a rolled-back transaction.
    const failures: string[] = [];
    for (const m of ALL_MIGRATIONS) {
      try {
        await db.exec(`BEGIN;\n${m.sql}\nROLLBACK;`);
      } catch (err) {
        await db.exec("ROLLBACK").catch(() => {});
        failures.push(`${m.id}: ${(err as Error).message}`);
      } finally {
        await db.exec("RESET ALL").catch(() => {});
      }
    }
    expect(failures).toEqual([]);
  }, 120_000);
});
