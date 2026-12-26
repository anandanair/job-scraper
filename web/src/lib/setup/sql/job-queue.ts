/**
 * DDL for migration 20261226_02_job_queue (mirrored in supabase_setup/init.sql).
 * Idempotent and PGlite-safe: re-running it changes nothing.
 */
export const JOB_QUEUE_SQL = `-- 1. Jobs the sites showed, waiting to be read and compared with the plan.
CREATE TABLE IF NOT EXISTS "public"."job_queue" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "source" text NOT NULL,
    "listing_id" text NOT NULL,
    "title" text NOT NULL,
    "company" text,
    "location" text,
    "url" text,
    "posted_at" timestamp with time zone,
    "found_at" timestamp with time zone DEFAULT now() NOT NULL,
    "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
    "search_words" text[] DEFAULT '{}'::text[] NOT NULL,
    "direction" text,
    "title_score" real,
    "title_plan_version" integer,
    "status" text DEFAULT 'waiting' NOT NULL,
    "score" smallint,
    "reason" text,
    "sorter" text,
    "plan_version" integer,
    "claim_id" uuid,
    "claimed_at" timestamp with time zone,
    "read_at" timestamp with time zone,
    "tries" smallint DEFAULT 0 NOT NULL,
    "next_try_at" timestamp with time zone,
    "post" jsonb,
    CONSTRAINT "job_queue_source_listing_key" UNIQUE ("source", "listing_id"),
    CONSTRAINT "job_queue_status_check" CHECK ("status" IN ('waiting', 'reading', 'good', 'maybe', 'no', 'not_opened', 'closed', 'failed'))
);

CREATE INDEX IF NOT EXISTS "idx_job_queue_status" ON "public"."job_queue" ("status", "source");
CREATE INDEX IF NOT EXISTS "idx_job_queue_read_at" ON "public"."job_queue" ("read_at");
CREATE INDEX IF NOT EXISTS "idx_job_queue_same_job" ON "public"."job_queue" (lower(btrim("company")), lower(btrim("title")));

COMMENT ON TABLE "public"."job_queue" IS 'Every job a site showed, until it is read and compared with the plan. One row per listing.';
COMMENT ON COLUMN "public"."job_queue"."listing_id" IS 'The id the job gets in jobs.job_id when it is a match.';
COMMENT ON COLUMN "public"."job_queue"."search_words" IS 'Search words (lowercase) that found it. Empty for company pages.';
COMMENT ON COLUMN "public"."job_queue"."claim_id" IS 'The visit reading this job now, so two computers never read the same one.';
COMMENT ON COLUMN "public"."job_queue"."claimed_at" IS 'When a visit last took this job.';
COMMENT ON COLUMN "public"."job_queue"."read_at" IS 'When its page was last opened. The daily limit per site counts these.';
COMMENT ON COLUMN "public"."job_queue"."post" IS 'The job as it was read, with its text. Removed after 14 days.';

ALTER TABLE "public"."job_queue" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."job_queue" FROM anon, authenticated;
GRANT ALL ON TABLE "public"."job_queue" TO "service_role";

-- 2. Add one page of listings. Says which are new, which were there already, and which repeat a
--    job (same company and title) found in the last p_repeat_days.
CREATE OR REPLACE FUNCTION "public"."queue_add_listings"("p_source" text, "p_rows" jsonb, "p_repeat_days" integer DEFAULT 14) RETURNS json
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    r record;
    v_added text[] := '{}';
    v_seen text[] := '{}';
    v_repeats text[] := '{}';
BEGIN
    FOR r IN
        SELECT * FROM jsonb_to_recordset(p_rows) AS x(
            "listing_id" text, "title" text, "company" text, "location" text, "url" text,
            "posted_at" timestamp with time zone, "search_word" text, "direction" text, "post" jsonb
        )
    LOOP
        UPDATE "public"."job_queue" q SET
            "last_seen_at" = now(),
            "search_words" = CASE
                WHEN r."search_word" IS NULL OR r."search_word" = ANY (q."search_words") THEN q."search_words"
                ELSE array_append(q."search_words", r."search_word")
            END,
            "direction" = COALESCE(r."direction", q."direction")
        WHERE q."source" = p_source AND q."listing_id" = r."listing_id";
        IF FOUND THEN
            v_seen := array_append(v_seen, r."listing_id");
            CONTINUE;
        END IF;

        IF EXISTS (
            SELECT 1 FROM "public"."job_queue" q
            WHERE lower(btrim(q."company")) = lower(btrim(r."company"))
              AND lower(btrim(q."title")) = lower(btrim(r."title"))
              AND btrim(r."company") <> ''
              AND q."found_at" > now() - make_interval(days => p_repeat_days)
              AND q."status" NOT IN ('not_opened', 'closed', 'failed')
              -- A company's own page lists one job per place, so another place is another job.
              AND (p_source NOT IN ('greenhouse', 'lever', 'ashby') OR q."source" <> p_source
                   OR lower(btrim(COALESCE(q."location", ''))) = lower(btrim(COALESCE(r."location", ''))))
        ) THEN
            v_repeats := array_append(v_repeats, r."listing_id");
            CONTINUE;
        END IF;

        INSERT INTO "public"."job_queue" ("source", "listing_id", "title", "company", "location", "url", "posted_at", "search_words", "direction", "post")
        VALUES (
            p_source, r."listing_id", r."title", r."company", r."location", r."url", r."posted_at",
            CASE WHEN r."search_word" IS NULL THEN '{}'::text[] ELSE ARRAY[r."search_word"] END,
            r."direction", NULLIF(r."post", 'null'::jsonb)
        )
        ON CONFLICT ("source", "listing_id") DO NOTHING;
        IF FOUND THEN
            v_added := array_append(v_added, r."listing_id");
        ELSE
            v_seen := array_append(v_seen, r."listing_id"); -- another computer added it just now
        END IF;
    END LOOP;
    RETURN json_build_object('added', v_added, 'seen', v_seen, 'repeats', v_repeats);
END;
$$;

REVOKE ALL ON FUNCTION "public"."queue_add_listings"("p_source" text, "p_rows" jsonb, "p_repeat_days" integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION "public"."queue_add_listings"("p_source" text, "p_rows" jsonb, "p_repeat_days" integer) TO service_role;`;
