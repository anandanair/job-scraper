/**
 * DDL for migration 20261221_03_job_sightings (mirrored in supabase_setup/init.sql).
 * Idempotent and PGlite-safe: re-running it changes nothing.
 */
export const JOB_SIGHTINGS_SQL = `-- 1. Every listing a scrape run sees: one row per (listing, source, search), the first time.
CREATE TABLE IF NOT EXISTS "public"."job_sightings" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "run_id" uuid,
    "listing_id" text NOT NULL,
    "source" text NOT NULL,
    "query" text DEFAULT '' NOT NULL,
    "title" text,
    "company" text,
    "location" text,
    "url" text,
    "stage" text NOT NULL,
    "skip_reason" text,
    "skip_detail" text,
    "matched_job_id" text,
    "triage_score" smallint,
    "settings_fp" text,
    "check_score" smallint,
    "checked_at" timestamp with time zone,
    "checked_by" text,
    "seen_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "job_sightings_listing_source_query_key" UNIQUE ("listing_id", "source", "query")
);

CREATE INDEX IF NOT EXISTS "idx_job_sightings_run_id" ON "public"."job_sightings" ("run_id");
CREATE INDEX IF NOT EXISTS "idx_job_sightings_seen_at" ON "public"."job_sightings" ("seen_at");
CREATE INDEX IF NOT EXISTS "idx_job_sightings_stage_seen_at" ON "public"."job_sightings" ("stage", "seen_at");

COMMENT ON TABLE "public"."job_sightings" IS 'Listings seen by scrape runs: which source and search found each one, how far it got (saved, known, skipped) and why it was skipped.';
COMMENT ON COLUMN "public"."job_sightings"."stage" IS 'saved = new job stored; known = matched a job already stored (matched_job_id); skipped = filtered out (skip_reason).';
COMMENT ON COLUMN "public"."job_sightings"."settings_fp" IS 'Fingerprint of the searches, filters and resume when the listing was judged; a skip is only remembered while it matches.';
COMMENT ON COLUMN "public"."job_sightings"."checked_by" IS 'spot_check (automatic sample of skipped jobs) or manual_check (Check this job).';

ALTER TABLE "public"."job_sightings" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."job_sightings" FROM anon, authenticated;
GRANT ALL ON TABLE "public"."job_sightings" TO "service_role";

-- 2. Permanent daily totals for skipped sightings after they are pruned.
CREATE TABLE IF NOT EXISTS "public"."search_stats_daily" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "day" date NOT NULL,
    "source" text NOT NULL,
    "query" text DEFAULT '' NOT NULL,
    "stage" text NOT NULL,
    "skip_reason" text DEFAULT '' NOT NULL,
    "count" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "search_stats_daily_key" UNIQUE ("day", "source", "query", "stage", "skip_reason")
);

COMMENT ON TABLE "public"."search_stats_daily" IS 'Daily counts of skipped sightings older than the retention window, per source, search and skip reason.';

ALTER TABLE "public"."search_stats_daily" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."search_stats_daily" FROM anon, authenticated;
GRANT ALL ON TABLE "public"."search_stats_daily" TO "service_role";

-- 3. Why a job was passed on, and whether a check rescued it.
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "pass_reason" text;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "rescued_by" text;
COMMENT ON COLUMN "public"."jobs"."pass_reason" IS 'Optional reason the user gave when passing on the job.';
COMMENT ON COLUMN "public"."jobs"."rescued_by" IS 'spot_check or manual_check when a filter skipped the job and a check found it was a good match.';

-- 4. Fold skipped sightings older than p_days into search_stats_daily, then delete them.
CREATE OR REPLACE FUNCTION "public"."roll_up_old_sightings"("p_days" integer DEFAULT 90) RETURNS integer
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_cutoff timestamp with time zone := now() - make_interval(days => GREATEST(p_days, 1));
    v_count integer;
BEGIN
    INSERT INTO "public"."search_stats_daily" ("day", "source", "query", "stage", "skip_reason", "count")
    SELECT (s."seen_at" AT TIME ZONE 'UTC')::date, s."source", s."query", s."stage", COALESCE(s."skip_reason", ''), count(*)::integer
    FROM "public"."job_sightings" s
    WHERE s."stage" = 'skipped' AND s."seen_at" < v_cutoff
    GROUP BY 1, 2, 3, 4, 5
    ON CONFLICT ("day", "source", "query", "stage", "skip_reason")
    DO UPDATE SET "count" = "search_stats_daily"."count" + EXCLUDED."count";

    DELETE FROM "public"."job_sightings" WHERE "stage" = 'skipped' AND "seen_at" < v_cutoff;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
END;
$$;

-- 5. Per source and search over the last p_days: what was seen, saved, scored, good, and what the user did.
CREATE OR REPLACE FUNCTION "public"."get_search_performance"("p_days" integer DEFAULT 30) RETURNS json
    LANGUAGE "plpgsql" STABLE
    AS $$
DECLARE
    v_since timestamp with time zone := now() - make_interval(days => GREATEST(p_days, 1));
    result json;
BEGIN
    WITH s AS (
        SELECT * FROM "public"."job_sightings" WHERE "seen_at" >= v_since
    ),
    linked AS (
        SELECT s."source", s."query", s."stage", s."listing_id", j."job_id",
               COALESCE(j."total_score", j."resume_score") AS score,
               j."is_interested", j."application_date", j."rescued_by"
        FROM s
        LEFT JOIN "public"."jobs" j
          ON s."stage" IN ('saved', 'known') AND j."job_id" = COALESCE(s."matched_job_id", s."listing_id")
    ),
    per_search AS (
        SELECT "source", "query",
            count(*) AS seen,
            count(*) FILTER (WHERE "stage" = 'saved') AS saved,
            count(*) FILTER (WHERE "stage" = 'known') AS known,
            count(*) FILTER (WHERE "stage" = 'skipped') AS skipped,
            count(*) FILTER (WHERE score IS NOT NULL) AS scored,
            count(*) FILTER (WHERE score >= 50) AS good,
            count(*) FILTER (WHERE score >= 70) AS great,
            count(*) FILTER (WHERE "is_interested" IS TRUE) AS interested,
            count(*) FILTER (WHERE "application_date" IS NOT NULL) AS applied,
            count(*) FILTER (WHERE "is_interested" IS FALSE) AS passed,
            count(*) FILTER (WHERE "rescued_by" IS NOT NULL) AS rescued
        FROM linked
        GROUP BY "source", "query"
    ),
    rolled AS (
        SELECT "source", "query", sum("count")::bigint AS skipped
        FROM "public"."search_stats_daily"
        WHERE "day" >= (v_since AT TIME ZONE 'UTC')::date
        GROUP BY "source", "query"
    ),
    merged AS (
        SELECT COALESCE(p."source", r."source") AS source,
               COALESCE(p."query", r."query") AS query,
               COALESCE(p.seen, 0) + COALESCE(r.skipped, 0) AS seen,
               COALESCE(p.saved, 0) AS saved,
               COALESCE(p.known, 0) AS known,
               COALESCE(p.skipped, 0) + COALESCE(r.skipped, 0) AS skipped,
               COALESCE(p.scored, 0) AS scored,
               COALESCE(p.good, 0) AS good,
               COALESCE(p.great, 0) AS great,
               COALESCE(p.interested, 0) AS interested,
               COALESCE(p.applied, 0) AS applied,
               COALESCE(p.passed, 0) AS passed,
               COALESCE(p.rescued, 0) AS rescued
        FROM per_search p
        FULL OUTER JOIN rolled r ON r."source" = p."source" AND r."query" = p."query"
    )
    SELECT json_build_object(
        'since', v_since,
        'searches', COALESCE((SELECT json_agg(m ORDER BY m.seen DESC) FROM merged m), '[]'::json),
        'totals', (
            SELECT json_build_object(
                'listings', count(DISTINCT ("source", "listing_id")),
                'jobs', count(DISTINCT "job_id"),
                'scored', count(DISTINCT "job_id") FILTER (WHERE score IS NOT NULL),
                'good', count(DISTINCT "job_id") FILTER (WHERE score >= 50),
                'great', count(DISTINCT "job_id") FILTER (WHERE score >= 70)
            ) FROM linked
        ),
        'checks', (
            SELECT json_build_object(
                'checked', count(*) FILTER (WHERE "checked_by" = 'spot_check'),
                'rescued', count(*) FILTER (WHERE "checked_by" = 'spot_check' AND "check_score" >= 50),
                'manual_checked', count(*) FILTER (WHERE "checked_by" = 'manual_check'),
                'manual_rescued', count(*) FILTER (WHERE "checked_by" = 'manual_check' AND "check_score" >= 50)
            ) FROM "public"."job_sightings" WHERE "checked_at" >= v_since
        )
    ) INTO result;
    RETURN result;
END;
$$;

-- 6. The same counts for one run, per source.
CREATE OR REPLACE FUNCTION "public"."get_run_funnel"("p_run_id" uuid) RETURNS json
    LANGUAGE "plpgsql" STABLE
    AS $$
DECLARE
    result json;
BEGIN
    WITH linked AS (
        SELECT s."source", s."stage", s."checked_by", s."check_score",
               COALESCE(j."total_score", j."resume_score") AS score
        FROM "public"."job_sightings" s
        LEFT JOIN "public"."jobs" j
          ON s."stage" IN ('saved', 'known') AND j."job_id" = COALESCE(s."matched_job_id", s."listing_id")
        WHERE s."run_id" = p_run_id
    ),
    per_source AS (
        SELECT "source",
            count(*) AS seen,
            count(*) FILTER (WHERE "stage" = 'saved') AS saved,
            count(*) FILTER (WHERE "stage" = 'known') AS known,
            count(*) FILTER (WHERE "stage" = 'skipped') AS skipped,
            count(*) FILTER (WHERE score IS NOT NULL) AS scored,
            count(*) FILTER (WHERE score >= 50) AS good,
            count(*) FILTER (WHERE score >= 70) AS great,
            count(*) FILTER (WHERE "checked_by" IS NOT NULL) AS checked,
            count(*) FILTER (WHERE "checked_by" IS NOT NULL AND "check_score" >= 50) AS rescued
        FROM linked
        GROUP BY "source"
    )
    SELECT json_build_object(
        'sources', COALESCE((SELECT json_agg(p ORDER BY p.seen DESC) FROM per_source p), '[]'::json)
    ) INTO result;
    RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION "public"."roll_up_old_sightings"("p_days" integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION "public"."roll_up_old_sightings"("p_days" integer) TO service_role;
REVOKE ALL ON FUNCTION "public"."get_search_performance"("p_days" integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION "public"."get_search_performance"("p_days" integer) TO service_role;
REVOKE ALL ON FUNCTION "public"."get_run_funnel"("p_run_id" uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION "public"."get_run_funnel"("p_run_id" uuid) TO service_role;`;
