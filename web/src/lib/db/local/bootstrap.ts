import { ALL_MIGRATIONS } from "@/lib/setup/migrations";

/**
 * Schema bootstrap for the local (PGlite) database. Runs inside the db-host process,
 * directly on the PGlite instance, before the socket server accepts clients.
 *
 * The same init.sql and migrations used for Supabase run here unchanged; a small shim
 * creates the Supabase roles, schemas and Realtime publication they refer to.
 */

/** The subset of the PGlite API the bootstrap needs (keeps this file testable). */
export interface BootstrapDb {
  exec(sql: string): Promise<unknown>;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

/**
 * Makes Supabase-specific statements in init.sql and migrations valid on plain Postgres:
 * GRANT ... TO anon/authenticated/service_role, policies TO anon, ALTER PUBLICATION
 * supabase_realtime, and objects placed in the extensions/graphql/vault schemas.
 */
export const LOCAL_SHIM_SQL = `
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        CREATE ROLE anon NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        CREATE ROLE service_role NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        CREATE PUBLICATION supabase_realtime;
    END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE SCHEMA IF NOT EXISTS graphql;
CREATE SCHEMA IF NOT EXISTS vault;
`;

/**
 * Removes CREATE EXTENSION statements. The Supabase extensions (pg_graphql, pgjwt,
 * supabase_vault, ...) do not exist in PGlite, and nothing in the schema uses them:
 * gen_random_uuid() is built into Postgres.
 */
export function prepareInitSqlForLocal(sql: string): string {
  return sql.replace(/^\s*CREATE EXTENSION\b[^;]*;\s*$/gim, "-- (local) extension skipped");
}

export interface LocalMigration {
  id: string;
  sql: string;
}

/**
 * Local-only schema, recorded in schema_migrations with a `local_` prefix.
 * change_log feeds live updates (lib/realtime/subscribe.ts) in place of Supabase Realtime.
 */
export const LOCAL_MIGRATIONS: LocalMigration[] = [
  {
    id: "local_20261220_01_change_log",
    sql: `
CREATE TABLE IF NOT EXISTS "public"."change_log" (
    "id" bigserial PRIMARY KEY,
    "table_name" text NOT NULL,
    "op" text NOT NULL,
    "new_row" jsonb,
    "old_row" jsonb,
    "at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_change_log_table_id" ON "public"."change_log" ("table_name", "id");

-- Jobs: only the fields the live-update hooks read (descriptions are large).
CREATE OR REPLACE FUNCTION "public"."local_log_jobs_change"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO public.change_log (table_name, op, new_row, old_row)
    VALUES (
        'jobs',
        TG_OP,
        CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE jsonb_build_object(
            'job_id', NEW.job_id,
            'is_active', NEW.is_active,
            'resume_score', NEW.resume_score,
            'customized_resume_id', NEW.customized_resume_id
        ) END,
        CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE jsonb_build_object(
            'job_id', OLD.job_id,
            'is_active', OLD.is_active,
            'resume_score', OLD.resume_score,
            'customized_resume_id', OLD.customized_resume_id
        ) END
    );
    RETURN NULL;
END;
$$;

-- Automation runs: the full row (the run history and run log show all of it).
CREATE OR REPLACE FUNCTION "public"."local_log_runs_change"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO public.change_log (table_name, op, new_row, old_row)
    VALUES (
        'automation_runs',
        TG_OP,
        CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END,
        CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END
    );
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS "local_jobs_change_log" ON "public"."jobs";
CREATE TRIGGER "local_jobs_change_log"
    AFTER INSERT OR UPDATE OR DELETE ON "public"."jobs"
    FOR EACH ROW EXECUTE FUNCTION "public"."local_log_jobs_change"();

DROP TRIGGER IF EXISTS "local_runs_change_log" ON "public"."automation_runs";
CREATE TRIGGER "local_runs_change_log"
    AFTER INSERT OR UPDATE OR DELETE ON "public"."automation_runs"
    FOR EACH ROW EXECUTE FUNCTION "public"."local_log_runs_change"();
`,
  },
];

/** How long change_log keeps rows; pollers that fall further behind just refresh. */
export const CHANGE_LOG_RETENTION_MINUTES = 15;

async function tableExists(db: BootstrapDb, name: string): Promise<boolean> {
  const { rows } = await db.query<{ exists: boolean }>(
    `SELECT to_regclass($1) IS NOT NULL AS exists`,
    [`public.${name}`]
  );
  return Boolean(rows[0]?.exists);
}

async function appliedVersions(db: BootstrapDb): Promise<Set<string>> {
  const { rows } = await db.query<{ version: string }>(`SELECT version FROM public.schema_migrations`);
  return new Set(rows.map((r) => r.version));
}

export interface BootstrapResult {
  created: boolean;
  appliedMigrations: string[];
}

/**
 * Brings a local database to the current schema:
 * 1. a new database gets the shim + the full init.sql (which seeds schema_migrations),
 * 2. pending shared migrations run through exec_migration (as on Supabase),
 * 3. pending local-only migrations run.
 * Session settings changed by init.sql (search_path = '') are reset afterwards,
 * because every client shares this one session.
 */
export async function bootstrapLocalDatabase(db: BootstrapDb, initSql: string): Promise<BootstrapResult> {
  const applied: string[] = [];
  let created = false;

  if (!(await tableExists(db, "schema_migrations")) && !(await tableExists(db, "jobs"))) {
    created = true;
    try {
      await db.exec(`BEGIN;\n${LOCAL_SHIM_SQL}\n${prepareInitSqlForLocal(initSql)}\nCOMMIT;`);
    } catch (err) {
      await db.exec("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      await db.exec("RESET ALL").catch(() => {});
    }
  } else {
    // Older local databases still need the shim objects new migrations may refer to.
    await db.exec(LOCAL_SHIM_SQL);
  }

  let versions = await appliedVersions(db);
  for (const migration of ALL_MIGRATIONS) {
    if (versions.has(migration.id)) continue;
    await db.query(`SELECT public.exec_migration($1, $2)`, [migration.id, migration.sql]);
    await db.exec("RESET ALL").catch(() => {});
    applied.push(migration.id);
  }

  versions = await appliedVersions(db);
  for (const migration of LOCAL_MIGRATIONS) {
    if (versions.has(migration.id)) continue;
    try {
      await db.exec(`BEGIN;\n${migration.sql}\nINSERT INTO public.schema_migrations (version) VALUES ('${migration.id}') ON CONFLICT DO NOTHING;\nCOMMIT;`);
    } catch (err) {
      await db.exec("ROLLBACK").catch(() => {});
      throw err;
    }
    applied.push(migration.id);
  }

  return { created, appliedMigrations: applied };
}

/** Periodic housekeeping (single-user Postgres has no autovacuum). */
export async function pruneChangeLog(db: BootstrapDb): Promise<void> {
  await db.exec(
    `DELETE FROM public.change_log WHERE at < now() - interval '${CHANGE_LOG_RETENTION_MINUTES} minutes'`
  );
}

export const VACUUM_TABLES = ["automation_runs", "change_log", "jobs"];

export async function vacuumHotTables(db: BootstrapDb): Promise<void> {
  for (const table of VACUUM_TABLES) {
    await db.exec(`VACUUM (ANALYZE) public.${table}`);
  }
}
