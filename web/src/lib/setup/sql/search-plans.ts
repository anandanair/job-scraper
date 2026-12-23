/**
 * DDL for migration 20261223_01_search_plans (mirrored in supabase_setup/init.sql).
 * Idempotent and PGlite-safe: re-running it changes nothing.
 */
export const SEARCH_PLANS_SQL = `-- 1. The user's search plan, one row per approved version plus at most one draft.
CREATE TABLE IF NOT EXISTS "public"."search_plans" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "version" integer,
    "status" text NOT NULL,
    "origin" text NOT NULL,
    "plan" jsonb NOT NULL,
    "changes" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "resume_fp" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "approved_at" timestamp with time zone,
    CONSTRAINT "search_plans_status_check" CHECK ("status" IN ('draft', 'active', 'superseded'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "search_plans_one_active" ON "public"."search_plans" ("status") WHERE "status" = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS "search_plans_one_draft" ON "public"."search_plans" ("status") WHERE "status" = 'draft';
CREATE UNIQUE INDEX IF NOT EXISTS "search_plans_version_key" ON "public"."search_plans" ("version");

COMMENT ON TABLE "public"."search_plans" IS 'Search plans: what the user wants and how to look for it. One active row drives searching and scoring; superseded rows are the history.';
COMMENT ON COLUMN "public"."search_plans"."changes" IS 'Edits proposed for the active plan, with reasons (draft rows only).';
COMMENT ON COLUMN "public"."search_plans"."resume_fp" IS 'Fingerprint of the resume the plan was made with, to notice a changed resume.';

ALTER TABLE "public"."search_plans" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."search_plans" FROM anon, authenticated;
GRANT ALL ON TABLE "public"."search_plans" TO "service_role";

-- 2. When each search word last ran on each site, so searches can take turns.
CREATE TABLE IF NOT EXISTS "public"."search_term_runs" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "source" text NOT NULL,
    "term" text NOT NULL,
    "last_run_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "search_term_runs_source_term_key" UNIQUE ("source", "term")
);

COMMENT ON TABLE "public"."search_term_runs" IS 'When each search word (lowercase) last finished on each site.';

ALTER TABLE "public"."search_term_runs" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."search_term_runs" FROM anon, authenticated;
GRANT ALL ON TABLE "public"."search_term_runs" TO "service_role";

-- 3. Which plan version and direction found a listing (run rows are pruned, so it is kept here).
ALTER TABLE "public"."job_sightings" ADD COLUMN IF NOT EXISTS "plan_version" integer;
ALTER TABLE "public"."job_sightings" ADD COLUMN IF NOT EXISTS "direction" text;
COMMENT ON COLUMN "public"."job_sightings"."plan_version" IS 'search_plans.version the run searched with (NULL before plans, or for converted settings).';
COMMENT ON COLUMN "public"."job_sightings"."direction" IS 'Id of the plan direction whose search word found the listing.';

-- 4. Make a plan the active one: keeps the old one as history and clears the draft, in one step.
CREATE OR REPLACE FUNCTION "public"."activate_search_plan"("p_plan" jsonb, "p_origin" text, "p_resume_fp" text DEFAULT NULL) RETURNS integer
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_version integer;
BEGIN
    LOCK TABLE "public"."search_plans" IN SHARE ROW EXCLUSIVE MODE;
    SELECT COALESCE(max("version"), 0) + 1 INTO v_version FROM "public"."search_plans";
    UPDATE "public"."search_plans" SET "status" = 'superseded' WHERE "status" = 'active';
    DELETE FROM "public"."search_plans" WHERE "status" = 'draft';
    INSERT INTO "public"."search_plans" ("version", "status", "origin", "plan", "resume_fp", "approved_at")
    VALUES (v_version, 'active', p_origin, p_plan, p_resume_fp, now());
    RETURN v_version;
END;
$$;

REVOKE ALL ON FUNCTION "public"."activate_search_plan"("p_plan" jsonb, "p_origin" text, "p_resume_fp" text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION "public"."activate_search_plan"("p_plan" jsonb, "p_origin" text, "p_resume_fp" text) TO service_role;`;
