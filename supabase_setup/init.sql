

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_graphql" WITH SCHEMA "graphql";






CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgjwt" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";





SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."jobs" (
    "job_id" "text" NOT NULL,
    "company" "text",
    "job_title" "text",
    "level" "text",
    "location" "text",
    "description" "text",
    "status" "text" DEFAULT 'new'::"text",
    "is_active" boolean DEFAULT true,
    "application_date" timestamp with time zone,
    "resume_score" smallint,
    "notes" "text",
    "scraped_at" timestamp with time zone DEFAULT "now"(),
    "last_checked" timestamp with time zone DEFAULT "now"(),
    "job_state" "text" DEFAULT 'new'::"text",
    "resume_score_stage" "text" DEFAULT 'initial'::"text" NOT NULL,
    "is_interested" boolean,
    "customized_resume_id" "uuid",
    "provider" "text",
    "posted_at" timestamp with time zone,
    "follow_up_at" timestamp with time zone,
    "next_event_at" timestamp with time zone,
    "next_event_label" "text",
    "status_history" "jsonb" DEFAULT '[]'::"jsonb",
    "salary_min" numeric,
    "salary_max" numeric,
    "salary_currency" "text",
    "salary_period" "text",
    "workplace_type" "text",
    "dream_score" smallint,
    "total_score" smallint,
    "score_breakdown" "jsonb",
    "application_url" "text",
    "snoozed_until" timestamp with time zone,
    "last_surfaced_at" timestamp with time zone
);

-- Upgrade existing jobs tables if columns are missing from earlier versions
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "company" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "job_title" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "level" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "location" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "description" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "status" "text" DEFAULT 'new'::"text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "is_active" boolean DEFAULT true;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "application_date" timestamp with time zone;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "resume_score" smallint;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "notes" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "scraped_at" timestamp with time zone DEFAULT "now"();
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "last_checked" timestamp with time zone DEFAULT "now"();
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "job_state" "text" DEFAULT 'new'::"text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "resume_score_stage" "text" DEFAULT 'initial'::"text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "is_interested" boolean;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "customized_resume_id" "uuid";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "provider" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "posted_at" timestamp with time zone;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "follow_up_at" timestamp with time zone;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "next_event_at" timestamp with time zone;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "next_event_label" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "status_history" "jsonb" DEFAULT '[]'::"jsonb";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "salary_min" numeric;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "salary_max" numeric;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "salary_currency" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "salary_period" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "workplace_type" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "dream_score" smallint;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "total_score" smallint;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "score_breakdown" "jsonb";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "application_url" "text";
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "snoozed_until" timestamp with time zone;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "last_surfaced_at" timestamp with time zone;


ALTER TABLE "public"."jobs" OWNER TO "postgres";


COMMENT ON COLUMN "public"."jobs"."job_id" IS 'LinkedIn''s unique job ID (from URN, e.g., ''3884913367'')';



COMMENT ON COLUMN "public"."jobs"."company" IS 'Company name';



COMMENT ON COLUMN "public"."jobs"."job_title" IS 'Job title';



COMMENT ON COLUMN "public"."jobs"."level" IS 'Seniority level (e.g., ''Entry level'', ''Mid-Senior level'')';



COMMENT ON COLUMN "public"."jobs"."location" IS 'Job location';



COMMENT ON COLUMN "public"."jobs"."description" IS 'Full job description';



COMMENT ON COLUMN "public"."jobs"."status" IS 'Workflow status (e.g., new, scored, applied, interviewing, rejected, expired, archived)';



COMMENT ON COLUMN "public"."jobs"."is_active" IS 'Is the job posting considered active on LinkedIn? (Checked periodically)';



COMMENT ON COLUMN "public"."jobs"."application_date" IS 'Timestamp when an application was submitted/attempted';



COMMENT ON COLUMN "public"."jobs"."resume_score" IS 'Score (0-100) indicating resume match, NULL if not scored yet';



COMMENT ON COLUMN "public"."jobs"."notes" IS 'User''s notes about the job/application';



COMMENT ON COLUMN "public"."jobs"."follow_up_at" IS 'Timestamp when the user wants a follow-up reminder for this application';



COMMENT ON COLUMN "public"."jobs"."next_event_at" IS 'Timestamp of the next scheduled event (e.g., interview, offer deadline)';



COMMENT ON COLUMN "public"."jobs"."next_event_label" IS 'Human-readable label for the next scheduled event (e.g., Technical Interview Round 2)';



COMMENT ON COLUMN "public"."jobs"."status_history" IS 'Append-only JSONB array of status transitions: [{from, to, at, note}]';



COMMENT ON COLUMN "public"."jobs"."scraped_at" IS 'Timestamp when the record was first added';



COMMENT ON COLUMN "public"."jobs"."last_checked" IS 'Timestamp when the record was last checked/updated by any script';



-- Drop any obsolete function overloads to prevent PostgREST PGRST203 ambiguity
DROP FUNCTION IF EXISTS "public"."get_applied_jobs_sorted"("p_page_number" integer, "p_page_size" integer);
DROP FUNCTION IF EXISTS "public"."get_applied_jobs_sorted"("p_page_number" integer, "p_page_size" integer, "p_provider" "text", "p_search_query" "text");
DROP FUNCTION IF EXISTS "public"."get_applied_jobs_sorted"("p_page_number" integer, "p_page_size" integer, "p_provider" "text", "p_search_query" "text", "p_application_status" "text");

CREATE OR REPLACE FUNCTION "public"."get_applied_jobs_sorted"("p_page_number" integer, "p_page_size" integer, "p_provider" "text" DEFAULT NULL::"text", "p_search_query" "text" DEFAULT NULL::"text", "p_application_status" "text" DEFAULT NULL::"text", "p_sort_by" "text" DEFAULT NULL::"text", "p_sort_order" "text" DEFAULT 'desc'::"text") RETURNS SETOF "public"."jobs"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  RETURN QUERY
  SELECT *
  FROM jobs j
  WHERE
    j.is_active = TRUE AND
    j.job_state = 'new' AND
    -- Conditionally apply application status filter
    (
      p_application_status IS NULL AND j.status IN ('applied', 'interviewing', 'offer', 'accepted', 'rejected', 'withdrawn', 'no_response') OR
      j.status = p_application_status
    )
    -- Conditionally apply provider filter
    AND (p_provider IS NULL OR j.provider = p_provider)
    -- Conditionally apply search query filter
    AND (
      p_search_query IS NULL OR
      j.job_title ILIKE '%' || p_search_query || '%' OR
      j.company ILIKE '%' || p_search_query || '%'
    )
  ORDER BY
    -- Primary sort based on p_sort_by and p_sort_order
    CASE
      WHEN p_sort_by = 'application_date' AND p_sort_order = 'asc' THEN j.application_date
      ELSE NULL -- Allows other CASE WHENs or the default sort to take over
    END ASC NULLS LAST,
    CASE
      WHEN p_sort_by = 'application_date' AND p_sort_order = 'desc' THEN j.application_date
      ELSE NULL
    END DESC NULLS LAST,
    CASE
      WHEN p_sort_by = 'resume_score' AND p_sort_order = 'asc' THEN j.resume_score
      ELSE NULL
    END ASC NULLS LAST,
    CASE
      WHEN p_sort_by = 'resume_score' AND p_sort_order = 'desc' THEN j.resume_score
      ELSE NULL
    END DESC NULLS LAST,
    CASE
      WHEN p_sort_by = 'follow_up_at' AND p_sort_order = 'asc' THEN j.follow_up_at
      ELSE NULL
    END ASC NULLS LAST,
    CASE
      WHEN p_sort_by = 'follow_up_at' AND p_sort_order = 'desc' THEN j.follow_up_at
      ELSE NULL
    END DESC NULLS LAST,
    -- Secondary / Default sort: by status priority, then by application_date descending
    CASE j.status
      WHEN 'offer' THEN 1
      WHEN 'interviewing' THEN 2
      WHEN 'applied' THEN 3
      WHEN 'accepted' THEN 4
      ELSE 5
    END ASC,
    j.application_date DESC
  LIMIT p_page_size
  OFFSET (p_page_number - 1) * p_page_size;
END;
$$;


ALTER FUNCTION "public"."get_applied_jobs_sorted"("p_page_number" integer, "p_page_size" integer, "p_provider" "text", "p_search_query" "text", "p_application_status" "text", "p_sort_by" "text", "p_sort_order" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_jobs_for_rescore"("p_limit_val" integer) RETURNS TABLE("job_id" "text", "job_title" "text", "company" "text", "description" "text", "level" "text", "resume_score" smallint, "resume_link" "text", "customized_resume_id" "uuid")
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    SELECT
        j.job_id,
        j.job_title,
        j.company,
        j.description,
        j.level,
        j.resume_score,
        cr.resume_link,
        j.customized_resume_id
    FROM
        jobs j
    INNER JOIN
        customized_resumes cr ON j.customized_resume_id = cr.id
    WHERE
        j.is_active = TRUE
        AND j.status = 'new'
        AND j.job_state = 'new'
        AND j.customized_resume_id IS NOT NULL
        AND cr.resume_link IS NOT NULL
        AND j.resume_score_stage = 'initial'
        AND j.is_interested IS NOT FALSE
    ORDER BY
        j.resume_score DESC
    LIMIT
        p_limit_val;
END;
$$;


ALTER FUNCTION "public"."get_jobs_for_rescore"("p_limit_val" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_jobs_for_resume_generation_custom_sort"("p_page_number" integer, "p_page_size" integer) RETURNS TABLE("job_id" "text", "company" "text", "job_title" "text", "level" "text", "location" "text", "description" "text", "status" "text", "is_active" boolean, "application_date" timestamp with time zone, "resume_score" smallint, "notes" "text", "scraped_at" timestamp with time zone, "last_checked" timestamp with time zone, "job_state" "text", "resume_score_stage" "text", "is_interested" boolean, "customized_resume_id" "uuid", "provider" "text")
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    SELECT
        j.job_id,
        j.company,
        j.job_title,
        j.level,
        j.location,
        j.description,
        j.status,
        j.is_active,
        j.application_date,
        j.resume_score,
        j.notes,
        j.scraped_at,
        j.last_checked,
        j.job_state,
        j.resume_score_stage,
        j.is_interested,
        j.customized_resume_id, -- Still selected, will be NULL
        j.provider
    FROM
        jobs j
    WHERE
        j.is_active = TRUE
        AND j.status = 'new'
        AND j.job_state = 'new'
        AND j.resume_score >= 70
        AND j.customized_resume_id IS NULL -- Key new filter
        AND j.is_interested IS NOT FALSE
    ORDER BY
        CASE
            WHEN j.is_interested IS TRUE THEN 1
            ELSE 2
        END ASC,
        j.resume_score DESC
    LIMIT p_page_size
    OFFSET (p_page_number - 1) * p_page_size;
END;
$$;


ALTER FUNCTION "public"."get_jobs_for_resume_generation_custom_sort"("p_page_number" integer, "p_page_size" integer) OWNER TO "postgres";


-- Drop obsolete 6-parameter overload to prevent PostgREST PGRST203 ambiguity
DROP FUNCTION IF EXISTS "public"."get_top_scored_jobs_custom_sort"("p_page_number" integer, "p_page_size" integer, "p_provider" "text", "p_min_score" integer, "p_max_score" integer, "p_is_interested_option" "text");

CREATE OR REPLACE FUNCTION "public"."get_top_scored_jobs_custom_sort"("p_page_number" integer, "p_page_size" integer, "p_provider" "text" DEFAULT NULL::"text", "p_min_score" integer DEFAULT 50, "p_max_score" integer DEFAULT 100, "p_is_interested_option" "text" DEFAULT NULL::"text", "p_search_query" "text" DEFAULT NULL::"text") RETURNS TABLE("job_id" "text", "company" "text", "job_title" "text", "level" "text", "location" "text", "description" "text", "status" "text", "is_active" boolean, "application_date" timestamp with time zone, "resume_score" smallint, "notes" "text", "scraped_at" timestamp with time zone, "last_checked" timestamp with time zone, "job_state" "text", "resume_score_stage" "text", "is_interested" boolean, "customized_resume_id" "uuid", "resume_link" "text", "provider" "text")
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    SELECT
        j.job_id,
        j.company,
        j.job_title,
        j.level,
        j.location,
        j.description,
        j.status,
        j.is_active,
        j.application_date,
        j.resume_score,
        j.notes,
        j.scraped_at,
        j.last_checked,
        j.job_state,
        j.resume_score_stage,
        j.is_interested,
        j.customized_resume_id,
        cr.resume_link,
        j.provider
    FROM
        jobs j
    INNER JOIN
        customized_resumes cr ON j.customized_resume_id = cr.id
    WHERE
        j.is_active = TRUE
        AND j.status = 'new'
        AND j.job_state = 'new'
        AND j.resume_score >= p_min_score
        AND j.resume_score <= p_max_score
        AND (p_provider IS NULL OR j.provider = p_provider)
        AND (
            p_is_interested_option IS NULL
            OR (p_is_interested_option = 'true' AND j.is_interested IS TRUE)
            OR (p_is_interested_option = 'false' AND j.is_interested IS FALSE)
            OR (p_is_interested_option = 'null_value' AND j.is_interested IS NULL)
        )
        AND ( -- Added search query condition
            p_search_query IS NULL 
            OR j.job_title ILIKE '%' || p_search_query || '%'
            OR j.company ILIKE '%' || p_search_query || '%'
        )
    ORDER BY
        CASE
            WHEN j.is_interested IS TRUE THEN 1
            WHEN j.is_interested IS NULL THEN 2
            WHEN j.is_interested IS FALSE THEN 3
            ELSE 4
        END,
        CASE
            WHEN j.resume_score_stage = 'custom' THEN 1
            WHEN j.resume_score_stage = 'initial' THEN 2
            ELSE 3
        END,
        j.resume_score DESC NULLS LAST,
        j.scraped_at DESC
    LIMIT p_page_size
    OFFSET (p_page_number - 1) * p_page_size;
END;
$$;


ALTER FUNCTION "public"."get_top_scored_jobs_custom_sort"("p_page_number" integer, "p_page_size" integer, "p_provider" "text", "p_min_score" integer, "p_max_score" integer, "p_is_interested_option" "text", "p_search_query" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_dashboard_stats"(
    "p_today_start" timestamp with time zone,
    "p_today_end" timestamp with time zone
) RETURNS "json"
    LANGUAGE "plpgsql" STABLE
    AS $$
DECLARE
    result json;
BEGIN
    SELECT json_build_object(
        'totalNewJobs', count(*) FILTER (WHERE is_active = true AND status = 'new' AND job_state = 'new'),
        'totalAppliedJobs', count(*) FILTER (WHERE is_active = true AND status IN ('applied', 'interviewing', 'offer') AND job_state = 'new'),
        'totalTopMatches', count(*) FILTER (WHERE is_active = true AND status IN ('new', 'resume_generated') AND job_state = 'new' AND (total_score >= 50 OR (total_score IS NULL AND resume_score >= 50))),
        'expiredJobsCount', count(*) FILTER (WHERE job_state = 'expired'),
        'pendingScoreJobsCount', count(*) FILTER (WHERE is_active = true AND status = 'new' AND job_state = 'new' AND resume_score IS NULL),
        'scoredJobsCount', count(*) FILTER (WHERE is_active = true AND status IN ('new', 'resume_generated') AND job_state = 'new' AND resume_score IS NOT NULL),
        'customResumeJobsCount', count(*) FILTER (WHERE is_active = true AND customized_resume_id IS NOT NULL),
        'noCustomResumeJobsCount', count(*) FILTER (WHERE is_active = true AND customized_resume_id IS NULL),
        'scoredWithOriginalResumeCount', count(*) FILTER (WHERE is_active = true AND status = 'new' AND job_state = 'new' AND resume_score IS NOT NULL AND resume_score_stage = 'initial'),
        'scoredWithCustomResumeCount', count(*) FILTER (WHERE is_active = true AND status IN ('new', 'resume_generated') AND job_state = 'new' AND resume_score IS NOT NULL AND resume_score_stage = 'custom'),
        'linkedInJobsCount', count(*) FILTER (WHERE is_active = true AND job_state = 'new' AND provider = 'linkedin'),
        'careersFutureJobsCount', count(*) FILTER (WHERE is_active = true AND job_state = 'new' AND provider = 'careers_future'),
        'remoteOkJobsCount', count(*) FILTER (WHERE is_active = true AND job_state = 'new' AND provider = 'remote_ok'),
        'atsJobsCount', count(*) FILTER (WHERE is_active = true AND job_state = 'new' AND provider IN ('greenhouse', 'lever', 'ashby')),
        'appliedTodayCount', count(*) FILTER (WHERE is_active = true AND status IN ('applied', 'interviewing', 'offer') AND job_state = 'new' AND application_date >= p_today_start AND application_date < p_today_end)
    )
    INTO result
    FROM "public"."jobs";

    RETURN result;
END;
$$;

ALTER FUNCTION "public"."get_dashboard_stats"("p_today_start" timestamp with time zone, "p_today_end" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_last_updated_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
   NEW.last_updated = now();
   RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_last_updated_column"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."customized_resumes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "email" "text" NOT NULL,
    "phone" "text",
    "location" "text",
    "summary" "text",
    "skills" "text"[],
    "education" "jsonb",
    "experience" "jsonb",
    "projects" "jsonb",
    "certifications" "jsonb",
    "languages" "text"[],
    "links" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "last_updated" timestamp with time zone DEFAULT "now"(),
    "resume_link" "text"
);


ALTER TABLE "public"."customized_resumes" OWNER TO "postgres";
-- Upgrade existing customized_resumes table if columns are missing
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "phone" "text";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "location" "text";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "summary" "text";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "skills" "text"[];
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "education" "jsonb";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "experience" "jsonb";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "projects" "jsonb";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "certifications" "jsonb";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "languages" "text"[];
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "links" "jsonb";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT "now"();
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "last_updated" timestamp with time zone DEFAULT "now"();
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "resume_link" "text";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "theme_config" "jsonb";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "custom_sections" "jsonb" DEFAULT '[]'::"jsonb";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "section_order" "jsonb";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "hidden_sections" "jsonb" DEFAULT '[]'::"jsonb";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "section_titles" "jsonb" DEFAULT '{}'::"jsonb";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "professional_title" "text";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "header_note" "text";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "hide_phone" boolean DEFAULT false;
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "hide_location" boolean DEFAULT false;
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "curation_plan" "jsonb";
ALTER TABLE "public"."customized_resumes" ADD COLUMN IF NOT EXISTS "tailoring_preferences" "jsonb";

















DO $$ 
BEGIN 
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customized_resumes_pkey') THEN 
    ALTER TABLE ONLY "public"."customized_resumes" ADD CONSTRAINT "customized_resumes_pkey" PRIMARY KEY ("id"); 
  END IF; 
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'jobs_pkey') THEN 
    ALTER TABLE ONLY "public"."jobs" ADD CONSTRAINT "jobs_pkey" PRIMARY KEY ("job_id"); 
  END IF; 
END $$;











CREATE INDEX IF NOT EXISTS "idx_jobs_company" ON "public"."jobs" USING "btree" ("company");



CREATE INDEX IF NOT EXISTS "idx_jobs_is_active" ON "public"."jobs" USING "btree" ("is_active");



CREATE INDEX IF NOT EXISTS "idx_jobs_job_title" ON "public"."jobs" USING "btree" ("job_title");



CREATE INDEX IF NOT EXISTS "idx_jobs_last_checked" ON "public"."jobs" USING "btree" ("last_checked");



CREATE INDEX IF NOT EXISTS "idx_jobs_resume_score" ON "public"."jobs" USING "btree" ("resume_score");



CREATE INDEX IF NOT EXISTS "idx_jobs_scraped_at" ON "public"."jobs" USING "btree" ("scraped_at");



CREATE INDEX IF NOT EXISTS "idx_jobs_status" ON "public"."jobs" USING "btree" ("status");

CREATE INDEX IF NOT EXISTS "idx_jobs_job_state" ON "public"."jobs" USING "btree" ("job_state");
CREATE INDEX IF NOT EXISTS "idx_jobs_provider" ON "public"."jobs" USING "btree" ("provider");
CREATE INDEX IF NOT EXISTS "idx_jobs_application_date" ON "public"."jobs" USING "btree" ("application_date");
CREATE INDEX IF NOT EXISTS "idx_jobs_follow_up_at" ON "public"."jobs" USING "btree" ("follow_up_at");
CREATE INDEX IF NOT EXISTS "idx_jobs_next_event_at" ON "public"."jobs" USING "btree" ("next_event_at");
CREATE INDEX IF NOT EXISTS "idx_jobs_total_score" ON "public"."jobs" ("total_score" DESC);
CREATE INDEX IF NOT EXISTS "idx_jobs_dream_score" ON "public"."jobs" ("dream_score" DESC);
CREATE INDEX IF NOT EXISTS "idx_jobs_active_status_state" ON "public"."jobs" ("is_active", "status", "job_state");



DROP TRIGGER IF EXISTS "update_customized_resumes_last_updated" ON "public"."customized_resumes";
CREATE TRIGGER "update_customized_resumes_last_updated" BEFORE UPDATE ON "public"."customized_resumes" FOR EACH ROW EXECUTE FUNCTION "public"."update_last_updated_column"();



DO $$ 
BEGIN 
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'jobs_customized_resume_id_fkey') THEN 
    ALTER TABLE ONLY "public"."jobs"
      ADD CONSTRAINT "jobs_customized_resume_id_fkey" FOREIGN KEY ("customized_resume_id") REFERENCES "public"."customized_resumes"("id") ON UPDATE CASCADE ON DELETE SET NULL;
  END IF; 
END $$;



ALTER TABLE "public"."customized_resumes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."jobs" ENABLE ROW LEVEL SECURITY;







ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";


GRANT ALL ON TABLE "public"."jobs" TO "anon";
GRANT ALL ON TABLE "public"."jobs" TO "authenticated";
GRANT ALL ON TABLE "public"."jobs" TO "service_role";



GRANT ALL ON FUNCTION "public"."get_applied_jobs_sorted"("p_page_number" integer, "p_page_size" integer, "p_provider" "text", "p_search_query" "text", "p_application_status" "text", "p_sort_by" "text", "p_sort_order" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_applied_jobs_sorted"("p_page_number" integer, "p_page_size" integer, "p_provider" "text", "p_search_query" "text", "p_application_status" "text", "p_sort_by" "text", "p_sort_order" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_applied_jobs_sorted"("p_page_number" integer, "p_page_size" integer, "p_provider" "text", "p_search_query" "text", "p_application_status" "text", "p_sort_by" "text", "p_sort_order" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_jobs_for_rescore"("p_limit_val" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_jobs_for_rescore"("p_limit_val" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_jobs_for_rescore"("p_limit_val" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."get_jobs_for_resume_generation_custom_sort"("p_page_number" integer, "p_page_size" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_jobs_for_resume_generation_custom_sort"("p_page_number" integer, "p_page_size" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_jobs_for_resume_generation_custom_sort"("p_page_number" integer, "p_page_size" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."get_top_scored_jobs_custom_sort"("p_page_number" integer, "p_page_size" integer, "p_provider" "text", "p_min_score" integer, "p_max_score" integer, "p_is_interested_option" "text", "p_search_query" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_top_scored_jobs_custom_sort"("p_page_number" integer, "p_page_size" integer, "p_provider" "text", "p_min_score" integer, "p_max_score" integer, "p_is_interested_option" "text", "p_search_query" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_top_scored_jobs_custom_sort"("p_page_number" integer, "p_page_size" integer, "p_provider" "text", "p_min_score" integer, "p_max_score" integer, "p_is_interested_option" "text", "p_search_query" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."get_dashboard_stats"("p_today_start" timestamp with time zone, "p_today_end" timestamp with time zone) TO "anon";
GRANT ALL ON FUNCTION "public"."get_dashboard_stats"("p_today_start" timestamp with time zone, "p_today_end" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_dashboard_stats"("p_today_start" timestamp with time zone, "p_today_end" timestamp with time zone) TO "service_role";



GRANT ALL ON FUNCTION "public"."update_last_updated_column"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_last_updated_column"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_last_updated_column"() TO "service_role";


GRANT ALL ON TABLE "public"."customized_resumes" TO "anon";
GRANT ALL ON TABLE "public"."customized_resumes" TO "authenticated";
GRANT ALL ON TABLE "public"."customized_resumes" TO "service_role";











ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES  TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES  TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES  TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES  TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS  TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS  TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS  TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS  TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES  TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES  TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES  TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES  TO "service_role";






RESET ALL;

-- --- Base Resume Table ---
-- Stores the parsed resume JSON data securely in the database.
-- This avoids committing sensitive resume files to the public repository.
CREATE TABLE IF NOT EXISTS "public"."base_resume" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "resume_data" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);

ALTER TABLE "public"."base_resume" OWNER TO "postgres";

DO $$ 
BEGIN 
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'base_resume_pkey') THEN 
    ALTER TABLE ONLY "public"."base_resume" ADD CONSTRAINT "base_resume_pkey" PRIMARY KEY ("id"); 
  END IF; 
END $$;

-- Auto-update the updated_at column on changes
-- NOTE: Cannot reuse update_last_updated_column() because it references
-- "last_updated" which doesn't exist on base_resume (which uses "updated_at").
CREATE OR REPLACE FUNCTION "public"."update_base_resume_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
   NEW.updated_at = now();
   RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_base_resume_updated_at_column"() OWNER TO "postgres";

DROP TRIGGER IF EXISTS "update_base_resume_updated_at" ON "public"."base_resume";
CREATE TRIGGER "update_base_resume_updated_at" BEFORE UPDATE ON "public"."base_resume" FOR EACH ROW EXECUTE FUNCTION "public"."update_base_resume_updated_at_column"();

ALTER TABLE "public"."base_resume" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE "public"."base_resume" TO "anon";
GRANT ALL ON TABLE "public"."base_resume" TO "authenticated";
GRANT ALL ON TABLE "public"."base_resume" TO "service_role";

-- --- Storage Setup (Deprecated) ---
-- PDFs are compiled dynamically on-the-fly in-memory via PDFKit (no object storage buckets required)

-- --- Resume Style Settings Table ---
CREATE TABLE IF NOT EXISTS "public"."resume_style_settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "name" "text" NOT NULL DEFAULT 'Modern Tech',
    "preset" "text" NOT NULL DEFAULT 'modern_tech',
    "is_active" boolean DEFAULT true,
    "theme_config" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT now(),
    "updated_at" timestamp with time zone DEFAULT now()
);

ALTER TABLE "public"."resume_style_settings" OWNER TO "postgres";
ALTER TABLE "public"."resume_style_settings" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE "public"."resume_style_settings" TO "anon";
GRANT ALL ON TABLE "public"."resume_style_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."resume_style_settings" TO "service_role";

-- --- App Configuration Settings Table ---
CREATE TABLE IF NOT EXISTS "public"."app_settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "llm_provider" "text" NOT NULL DEFAULT 'gemini',
    "llm_model" "text" NOT NULL DEFAULT 'gemini-3.8-flash',
    "llm_api_key" "text",
    "llm_base_url" "text",
    "llm_tier" "text" NOT NULL DEFAULT 'free',
    "linkedin_search_queries" "jsonb" NOT NULL DEFAULT '["Software Engineer", "Full Stack Developer"]'::"jsonb",
    "linkedin_location" "text" NOT NULL DEFAULT 'Singapore',
    "linkedin_geo_id" "text" NOT NULL DEFAULT '102454443',
    "linkedin_job_type" "text" DEFAULT 'F',
    "linkedin_job_posting_date" "text" DEFAULT 'r86400',
    "linkedin_f_wt" "text" DEFAULT '1,2,3',
    "careers_future_search_queries" "jsonb" NOT NULL DEFAULT '["Software Engineer", "Frontend Developer"]'::"jsonb",
    "careers_future_search_categories" "jsonb" DEFAULT '["Information Technology"]'::"jsonb",
    "careers_future_search_employment_types" "jsonb" DEFAULT '["Full Time"]'::"jsonb",
    "scraping_sources" "jsonb" NOT NULL DEFAULT '["linkedin"]'::"jsonb",
    "jobs_to_score_per_run" integer NOT NULL DEFAULT 10,
    "jobs_to_customize_per_run" integer NOT NULL DEFAULT 2,
    "max_jobs_per_search" "jsonb" DEFAULT '{"linkedin": 10, "careers_future": 20}'::"jsonb",
    "llm_max_rpm" integer NOT NULL DEFAULT 10,
    "llm_request_delay_seconds" integer NOT NULL DEFAULT 8,
    "llm_daily_request_budget" integer NOT NULL DEFAULT 0,
    "schedule_timezone" text NOT NULL DEFAULT 'Asia/Singapore',
    "schedule_hour" integer NOT NULL DEFAULT 19,
    "schedule_minute" integer NOT NULL DEFAULT 0,
    "last_scraped_at" timestamp with time zone,
    "dream_job_profile" jsonb DEFAULT '{}'::jsonb,
    "search_locations" jsonb DEFAULT '[]'::jsonb,
    "job_search_mode" text DEFAULT 'get_hired_fast',
    "linkedin_relevance_strictness" text NOT NULL DEFAULT 'balanced',
    "linkedin_sort_by" text NOT NULL DEFAULT 'relevance',
    "setup_step" integer NOT NULL DEFAULT 1,
    "setup_completed" boolean NOT NULL DEFAULT false,
    "daily_apply_goal" integer NOT NULL DEFAULT 3,
    "habit_state" jsonb DEFAULT '{}'::jsonb,
    "screening_vault" jsonb DEFAULT '{}'::jsonb,
    "appearance_palette" text DEFAULT NULL,
    "appearance_mode" text DEFAULT NULL,
    "sorter_provider" text DEFAULT NULL,
    "sorter_api_key" text DEFAULT NULL,
    "created_at" timestamp with time zone DEFAULT now(),
    "updated_at" timestamp with time zone DEFAULT now()
);

ALTER TABLE "public"."app_settings" OWNER TO "postgres";
ALTER TABLE "public"."app_settings" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE "public"."app_settings" TO "anon";
GRANT ALL ON TABLE "public"."app_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."app_settings" TO "service_role";


-- Upgrade existing app_settings if columns are missing from earlier builds
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "llm_tier" "text" NOT NULL DEFAULT 'free';
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "setup_step" integer NOT NULL DEFAULT 1;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "setup_completed" boolean NOT NULL DEFAULT false;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "careers_future_search_queries" "jsonb" NOT NULL DEFAULT '["Software Engineer", "Frontend Developer"]'::"jsonb";
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "careers_future_search_categories" "jsonb" DEFAULT '["Information Technology"]'::"jsonb";
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "careers_future_search_employment_types" "jsonb" DEFAULT '["Full Time"]'::"jsonb";
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "scraping_sources" "jsonb" NOT NULL DEFAULT '["linkedin"]'::"jsonb";
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "jobs_to_score_per_run" integer NOT NULL DEFAULT 10;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "jobs_to_customize_per_run" integer NOT NULL DEFAULT 2;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "max_jobs_per_search" "jsonb" DEFAULT '{"linkedin": 10, "careers_future": 20}'::"jsonb";
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "llm_max_rpm" integer NOT NULL DEFAULT 10;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "llm_request_delay_seconds" integer NOT NULL DEFAULT 8;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "llm_daily_request_budget" integer NOT NULL DEFAULT 0;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "dream_job_profile" jsonb DEFAULT '{}'::jsonb;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "search_locations" jsonb DEFAULT '[]'::jsonb;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "job_search_mode" text DEFAULT 'get_hired_fast';
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "linkedin_relevance_strictness" text NOT NULL DEFAULT 'balanced';
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "linkedin_sort_by" text NOT NULL DEFAULT 'relevance';
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "llm_base_url" "text";
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "automation_mode" text DEFAULT NULL;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "github_repo_owner" text DEFAULT NULL;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "github_repo_name" text DEFAULT NULL;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "daily_apply_goal" integer NOT NULL DEFAULT 3;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "habit_state" jsonb DEFAULT '{}'::jsonb;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "screening_vault" jsonb DEFAULT '{}'::jsonb;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "appearance_palette" text DEFAULT NULL;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "appearance_mode" text DEFAULT NULL;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "sorter_provider" text DEFAULT NULL;
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "sorter_api_key" text DEFAULT NULL;

-- Seed singleton default configuration if no row exists
INSERT INTO "public"."app_settings" (id)
SELECT '00000000-0000-0000-0000-000000000001'::uuid
WHERE NOT EXISTS (SELECT 1 FROM "public"."app_settings");

-- --- LinkedIn Geo Locations Catalog ---
CREATE TABLE IF NOT EXISTS "public"."linkedin_geo_locations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "name" "text" NOT NULL,
    "country" "text" NOT NULL,
    "geo_id" "text" NOT NULL UNIQUE,
    "entity_type" "text" DEFAULT 'Country',
    "is_preset" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT now()
);

ALTER TABLE "public"."linkedin_geo_locations" OWNER TO "postgres";
ALTER TABLE "public"."linkedin_geo_locations" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE "public"."linkedin_geo_locations" TO "anon";
GRANT ALL ON TABLE "public"."linkedin_geo_locations" TO "authenticated";
GRANT ALL ON TABLE "public"."linkedin_geo_locations" TO "service_role";

DROP POLICY IF EXISTS "Allow public read access to geo locations" ON "public"."linkedin_geo_locations";
CREATE POLICY "Allow public read access to geo locations" ON "public"."linkedin_geo_locations"
    FOR SELECT TO "anon", "authenticated", "service_role" USING (true);

DROP POLICY IF EXISTS "Allow insert to geo locations" ON "public"."linkedin_geo_locations";
CREATE POLICY "Allow insert to geo locations" ON "public"."linkedin_geo_locations"
    FOR INSERT TO "anon", "authenticated", "service_role" WITH CHECK (true);

-- Seed initial preset locations
INSERT INTO "public"."linkedin_geo_locations" ("name", "country", "geo_id", "entity_type", "is_preset") VALUES
('Singapore', 'Singapore', '102454443', 'Country', true),
('Malaysia', 'Malaysia', '106604213', 'Country', true),
('Kuala Lumpur', 'Malaysia', '104246733', 'Capital / Metro', true),
('Selangor', 'Malaysia', '105151591', 'State / Region', true),
('India', 'India', '102713980', 'Country', true),
('Greater Bengaluru Area', 'India', '90009633', 'Major Metro Hub', true),
('Mumbai Metropolitan Region', 'India', '90009639', 'Major Metro Hub', true),
('Delhi', 'India', '106187582', 'Major Metro Hub', true),
('Dubai / United Arab Emirates', 'United Arab Emirates', '100205264', 'Metro / Country', true),
('United States', 'United States', '103644278', 'Country', true),
('United Kingdom', 'United Kingdom', '102257491', 'Country', true),
('Canada', 'Canada', '101174742', 'Country', true),
('Australia', 'Australia', '101452733', 'Country', true),
('Japan', 'Japan', '101355337', 'Country', true),
('China', 'China', '102890883', 'Country', true),
('Worldwide / Remote', 'Worldwide', '92000000', 'Global', true)
ON CONFLICT ("geo_id") DO NOTHING;

-- --- Schema Migrations & Automated DDL Execution Helper ---
CREATE TABLE IF NOT EXISTS "public"."schema_migrations" (
    "version" text PRIMARY KEY,
    "applied_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE "public"."schema_migrations" OWNER TO "postgres";
ALTER TABLE "public"."schema_migrations" ENABLE ROW LEVEL SECURITY;

-- Migration bookkeeping is server-side only. Clients must never be able to
-- forge or delete a version row, otherwise they could suppress real migrations.
REVOKE ALL ON TABLE "public"."schema_migrations" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."schema_migrations" TO "service_role";

-- Drop the legacy single-argument overload so PostgREST cannot resolve
-- exec_migration() ambiguously (PGRST203).
DROP FUNCTION IF EXISTS "public"."exec_migration"("sql_query" text);

-- Applies one versioned migration atomically.
--   * SECURITY DEFINER + pinned search_path prevents search_path hijacking.
--     public must come first so unqualified DDL in a migration targets the
--     application schema rather than pg_catalog.
--   * pg_advisory_xact_lock serializes concurrent callers (multiple tabs,
--     launcher + browser, retries) so DDL never runs twice.
--   * The version row is written by the function itself, so a migration can
--     never be applied without being recorded.
CREATE OR REPLACE FUNCTION "public"."exec_migration"("p_version" text, "sql_query" text) RETURNS void
    LANGUAGE "plpgsql"
    SECURITY DEFINER
    SET search_path = public, pg_catalog, pg_temp
    AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(hashtext('jobtrack_schema_migrations'));

    IF EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = p_version) THEN
        RETURN;
    END IF;

    EXECUTE sql_query;

    INSERT INTO public.schema_migrations (version) VALUES (p_version)
    ON CONFLICT (version) DO NOTHING;
END;
$$;

ALTER FUNCTION "public"."exec_migration"("p_version" text, "sql_query" text) OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."exec_migration"("p_version" text, "sql_query" text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION "public"."exec_migration"("p_version" text, "sql_query" text) TO service_role;

-- Read-only probe so the app can detect the booster without executing DDL.
CREATE OR REPLACE FUNCTION "public"."has_migration_booster"() RETURNS boolean
    LANGUAGE "sql" STABLE
    SECURITY DEFINER
    SET search_path = public, pg_catalog, pg_temp
    AS $$
    SELECT to_regprocedure('public.exec_migration(text, text)') IS NOT NULL;
$$;

ALTER FUNCTION "public"."has_migration_booster"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."has_migration_booster"() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION "public"."has_migration_booster"() TO service_role;



-- Automation Runs Telemetry Table
CREATE TABLE IF NOT EXISTS "public"."automation_runs" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "workflow_name" text NOT NULL,
    "workflow_id" text NOT NULL,
    "status" text NOT NULL,
    "trigger_type" text NOT NULL,
    "started_at" timestamp with time zone DEFAULT now() NOT NULL,
    "completed_at" timestamp with time zone,
    "duration_seconds" integer,
    "summary" text,
    "metrics" jsonb DEFAULT '{}'::jsonb,
    "error_count" integer DEFAULT 0 NOT NULL,
    "warning_count" integer DEFAULT 0 NOT NULL,
    "error_message" text,
    "errors_list" jsonb DEFAULT '[]'::jsonb,
    "log_output" text,
    "github_run_id" text,
    "github_run_number" text,
    "github_run_url" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_automation_runs_started_at" ON "public"."automation_runs" ("started_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_automation_runs_workflow_id" ON "public"."automation_runs" ("workflow_id");
CREATE INDEX IF NOT EXISTS "idx_automation_runs_status" ON "public"."automation_runs" ("status");

ALTER TABLE "public"."automation_runs" ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE "public"."automation_runs" TO "anon", "authenticated", "service_role";

-- ============================================================================
-- COVER LETTERS (On-demand custom tailored cover letters per job)
-- ============================================================================
CREATE TABLE IF NOT EXISTS "public"."cover_letters" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "job_id" text NOT NULL UNIQUE REFERENCES "public"."jobs"("job_id") ON DELETE CASCADE,
    "content" text NOT NULL,
    "tone" text DEFAULT 'confident_professional' NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_cover_letters_job_id" ON "public"."cover_letters" ("job_id");

ALTER TABLE "public"."cover_letters" ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE "public"."cover_letters" TO "anon", "authenticated", "service_role";

-- ============================================================================
-- SCREENING QUESTIONS & ANSWER LIBRARY (Apply Kit question cards + reusable answers)
-- ============================================================================
CREATE TABLE IF NOT EXISTS "public"."answer_library" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "question" text NOT NULL,
    "notes" text,
    "answer" text DEFAULT ''::text NOT NULL,
    "source_job_id" text REFERENCES "public"."jobs"("job_id") ON DELETE SET NULL,
    "source_company" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."job_screening_questions" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "job_id" text NOT NULL REFERENCES "public"."jobs"("job_id") ON DELETE CASCADE,
    "position" integer DEFAULT 0 NOT NULL,
    "question" text DEFAULT ''::text NOT NULL,
    "notes" text,
    "answer" text,
    "max_length" integer,
    "library_id" uuid REFERENCES "public"."answer_library"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_job_screening_questions_job_id" ON "public"."job_screening_questions" ("job_id", "position");

-- Server-only tables (service role); browser roles get nothing.
ALTER TABLE "public"."answer_library" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."job_screening_questions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."answer_library" FROM anon, authenticated;
REVOKE ALL ON TABLE "public"."job_screening_questions" FROM anon, authenticated;
GRANT ALL ON TABLE "public"."answer_library" TO "service_role";
GRANT ALL ON TABLE "public"."job_screening_questions" TO "service_role";

-- ============================================================================
-- JOB INTERVIEW PREP (On-demand custom interview preparation guides per job)
-- ============================================================================
CREATE TABLE IF NOT EXISTS "public"."job_interview_prep" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "job_id" text NOT NULL UNIQUE REFERENCES "public"."jobs"("job_id") ON DELETE CASCADE,
    "technical_questions" jsonb DEFAULT '[]'::jsonb,
    "behavioral_star" jsonb DEFAULT '[]'::jsonb,
    "reverse_questions" jsonb DEFAULT '[]'::jsonb,
    "company_brief" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_job_interview_prep_job_id" ON "public"."job_interview_prep" ("job_id");
CREATE INDEX IF NOT EXISTS "idx_jobs_dream_score" ON "public"."jobs" ("dream_score" DESC);
CREATE INDEX IF NOT EXISTS "idx_jobs_workplace_type" ON "public"."jobs" ("workplace_type");
CREATE INDEX IF NOT EXISTS "idx_jobs_salary_min" ON "public"."jobs" ("salary_min");

ALTER TABLE "public"."job_interview_prep" ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE "public"."job_interview_prep" TO "anon", "authenticated", "service_role";

-- ============================================================================
-- COMPANY PROFILES (Cached real-time company intelligence & employee sentiment)
-- ============================================================================
CREATE TABLE IF NOT EXISTS "public"."company_profiles" (
    "company_name" text NOT NULL PRIMARY KEY,
    "domain" text,
    "industry" text,
    "size_band" text,
    "headquarters" text,
    "glassdoor_rating" numeric(3, 1),
    "glassdoor_reviews_count" integer,
    "culture_summary" text,
    "source_snippets" jsonb DEFAULT '[]'::jsonb,
    "ticker" text,
    "pulse_data" jsonb DEFAULT '{}'::jsonb,
    "hiring_snapshot" jsonb DEFAULT '{}'::jsonb,
    "dossier" jsonb DEFAULT '{}'::jsonb,
    "pulse_updated_at" timestamp with time zone,
    "deep_updated_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_company_profiles_updated_at" ON "public"."company_profiles" ("updated_at" DESC);
ALTER TABLE "public"."company_profiles" ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE "public"."company_profiles" TO "anon", "authenticated", "service_role";
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'company_profiles' AND policyname = 'Allow public all access on company_profiles'
    ) THEN
        NULL; -- company_profiles is server-only (see browser access lockdown at end of file)
    END IF;
END $$;

-- Jobs RLS policy and Realtime publication
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'jobs' AND policyname = 'Allow public all access on jobs'
    ) THEN
        CREATE POLICY "Allow public all access on jobs" ON "public"."jobs" FOR ALL USING (true);
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'jobs'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE "public"."jobs";
    END IF;
END $$;

ALTER TABLE "public"."jobs" REPLICA IDENTITY FULL;

-- Automation Runs RLS read policy and Realtime publication
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'automation_runs'
          AND policyname = 'Allow public read access on automation_runs'
    ) THEN
        CREATE POLICY "Allow public read access on automation_runs"
            ON "public"."automation_runs"
            FOR SELECT
            TO anon, authenticated
            USING (true);
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'automation_runs'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE "public"."automation_runs";
    END IF;
END $$;

ALTER TABLE "public"."automation_runs" REPLICA IDENTITY FULL;

-- ============================================================================
-- Job scoring attempt tracking (mirrors migration 20261212_02_job_score_attempts)
-- ============================================================================
-- 1. Track failed scoring attempts so unscoreable jobs stop starving the scoring queue
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "score_attempts" integer DEFAULT 0 NOT NULL;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "last_score_error" text;

-- 2. Index for the scorer's pending-queue lookup
CREATE INDEX IF NOT EXISTS "idx_jobs_unscored_queue"
    ON "public"."jobs" ("score_attempts", "scraped_at" DESC)
    WHERE "resume_score" IS NULL AND "is_active" = true;

-- ============================================================================
-- Daily Apply Sprint & Habit Engine (mirrors migration 20261217_01_daily_apply_sprint_and_habits)
-- ============================================================================
CREATE INDEX IF NOT EXISTS "idx_jobs_sprint_snooze"
    ON "public"."jobs" ("snoozed_until")
    WHERE "is_active" = true AND "job_state" = 'new';

-- ============================================================================
-- Application Journey Tracking (mirrors migration 20261217_02_application_journey)
-- ============================================================================
-- 1. Steps (interviews, follow-ups) and closing outcome per application
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "application_steps" jsonb DEFAULT '[]'::jsonb;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "application_outcome" jsonb;

COMMENT ON COLUMN "public"."jobs"."application_steps" IS 'Application journey steps: [{id, type, at, done, feeling, note, contact, created_at}]';
COMMENT ON COLUMN "public"."jobs"."application_outcome" IS 'How a closed application ended: {reasons, note, reached_step, closed_at}';

-- 2. Turn existing scheduled events into steps (past events count as done)
UPDATE "public"."jobs"
SET "application_steps" = jsonb_build_array(jsonb_build_object(
      'id', 'migrated_' || "job_id",
      'type', 'other',
      'at', to_jsonb("next_event_at"),
      'done', "next_event_at" < now(),
      'note', "next_event_label",
      'created_at', to_jsonb(now())
    ))
WHERE "next_event_at" IS NOT NULL
  AND ("application_steps" IS NULL OR "application_steps" = '[]'::jsonb)
  AND "status" IN ('applied', 'interviewing', 'offer', 'rejected');

-- ============================================================================
-- Browser (anon) access lockdown (mirrors migration 20261212_01_lockdown_anon_access)
-- ============================================================================
-- 1. Replace the permissive "public all access" policies. The browser (anon key) only needs
--    SELECT on jobs and automation_runs for Realtime; all writes go through the server.
DROP POLICY IF EXISTS "Allow public all access on jobs" ON "public"."jobs";
DROP POLICY IF EXISTS "Allow public all access on company_profiles" ON "public"."company_profiles";

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'jobs' AND policyname = 'Allow public read access on jobs'
    ) THEN
        CREATE POLICY "Allow public read access on jobs"
            ON "public"."jobs"
            FOR SELECT
            TO anon, authenticated
            USING (true);
    END IF;
END $$;

-- 2. Browser roles may not write to any app table.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA "public" FROM anon, authenticated;

-- 3. Browser roles may only read the two Realtime tables.
DO $$
DECLARE
    t record;
BEGIN
    FOR t IN
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public' AND tablename NOT IN ('jobs', 'automation_runs')
    LOOP
        EXECUTE format('REVOKE SELECT ON "public".%I FROM anon, authenticated', t.tablename);
    END LOOP;
END $$;

-- 4. Future tables and functions are not granted to browser roles by default.
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM anon, authenticated;

-- ============================================================================
-- Daily Scoring Limit (mirrors migration 20261218_02_jobs_scored_at)
-- ============================================================================
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "scored_at" timestamp with time zone;
CREATE INDEX IF NOT EXISTS "idx_jobs_scored_at" ON "public"."jobs" ("scored_at") WHERE "scored_at" IS NOT NULL;
COMMENT ON COLUMN "public"."jobs"."scored_at" IS 'When the job was last scored by AI (counts toward the daily scoring limit).';

-- Data moved to this computer (mirrors migration 20261221_01_data_moved_to_local_marker)
-- Set on a Supabase project after its data was moved to the local database; cloud runs skip.
ALTER TABLE "public"."app_settings" ADD COLUMN IF NOT EXISTS "data_moved_to_local_at" timestamp with time zone DEFAULT NULL;

-- ============================================================================
-- LinkedIn pause after rate limits (mirrors migration 20261221_02_scraper_cooldowns)
-- ============================================================================
CREATE TABLE IF NOT EXISTS "public"."scraper_cooldowns" (
    "key" text NOT NULL PRIMARY KEY,
    "cooldown_until" timestamp with time zone,
    "last_state" text,
    "last_status" integer,
    "strikes" integer DEFAULT 0 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE "public"."scraper_cooldowns" IS 'Per site and environment (e.g. linkedin:local, linkedin:github): when the site may be contacted again after a rate limit or block.';

ALTER TABLE "public"."scraper_cooldowns" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."scraper_cooldowns" FROM anon, authenticated;
GRANT ALL ON TABLE "public"."scraper_cooldowns" TO "service_role";

-- Search funnel tracking (mirrors migration 20261221_03_job_sightings)
-- 1. Every listing a scrape run sees: one row per (listing, source, search), the first time.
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
GRANT EXECUTE ON FUNCTION "public"."get_run_funnel"("p_run_id" uuid) TO service_role;

-- ============================================================================
-- Search plan (mirrors migration 20261223_01_search_plans)
-- ============================================================================
-- 1. The user's search plan, one row per approved version plus at most one draft.
CREATE TABLE IF NOT EXISTS "public"."search_plans" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "version" integer,
    "status" text NOT NULL,
    "origin" text NOT NULL,
    "plan" jsonb NOT NULL,
    "resume_fp" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "approved_at" timestamp with time zone,
    CONSTRAINT "search_plans_status_check" CHECK ("status" IN ('draft', 'active', 'superseded'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "search_plans_one_active" ON "public"."search_plans" ("status") WHERE "status" = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS "search_plans_one_draft" ON "public"."search_plans" ("status") WHERE "status" = 'draft';
CREATE UNIQUE INDEX IF NOT EXISTS "search_plans_version_key" ON "public"."search_plans" ("version");

COMMENT ON TABLE "public"."search_plans" IS 'Search plans: what the user wants and how to look for it. One active row drives searching and scoring; superseded rows are the history.';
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
GRANT EXECUTE ON FUNCTION "public"."activate_search_plan"("p_plan" jsonb, "p_origin" text, "p_resume_fp" text) TO service_role;

-- ============================================================================
-- Planning interview (mirrors migration 20261224_01_plan_interviews)
-- ============================================================================
-- 1. Interviews that make or change the search plan. Finished ones are kept: they hold the user's own words.
CREATE TABLE IF NOT EXISTS "public"."plan_interviews" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "kind" text NOT NULL,
    "status" text DEFAULT 'open' NOT NULL,
    "revision" integer DEFAULT 1 NOT NULL,
    "basics" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "turns" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "recap" jsonb,
    "next_step" text DEFAULT 'any' NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "plan_interviews_kind_check" CHECK ("kind" IN ('full', 'change')),
    CONSTRAINT "plan_interviews_status_check" CHECK ("status" IN ('open', 'done', 'dropped'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "plan_interviews_one_open" ON "public"."plan_interviews" ("status") WHERE "status" = 'open';

COMMENT ON TABLE "public"."plan_interviews" IS 'Interviews about the job someone wants: a whole plan (full) or something different in it (change). At most one is open.';
COMMENT ON COLUMN "public"."plan_interviews"."revision" IS 'Grows with every change, so an outdated tab cannot overwrite a newer answer.';
COMMENT ON COLUMN "public"."plan_interviews"."turns" IS 'Questions with their answers, and things the user said by themselves, in order.';
COMMENT ON COLUMN "public"."plan_interviews"."recap" IS 'What the AI understood, waiting for the user to agree.';

ALTER TABLE "public"."plan_interviews" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."plan_interviews" FROM anon, authenticated;
GRANT ALL ON TABLE "public"."plan_interviews" TO "service_role";

-- 2. A draft next to an active plan now holds the whole suggested plan. Early databases kept a list of edits there.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'search_plans' AND column_name = 'changes') THEN
        DELETE FROM "public"."search_plans" WHERE "status" = 'draft' AND "changes" <> '[]'::jsonb;
        ALTER TABLE "public"."search_plans" DROP COLUMN "changes";
    END IF;
END;
$$;

-- ============================================================================
-- Job queue (mirrors migration 20261226_02_job_queue)
-- ============================================================================
-- 1. Jobs the sites showed, waiting to be read and compared with the plan.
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
GRANT EXECUTE ON FUNCTION "public"."queue_add_listings"("p_source" text, "p_rows" jsonb, "p_repeat_days" integer) TO service_role;

-- ============================================================================
-- Visits to the job queue (mirrors migration 20261226_03_queue_visits)
-- ============================================================================
ALTER TABLE "public"."job_queue" ADD COLUMN IF NOT EXISTS "place_fit" real;
ALTER TABLE "public"."job_queue" ADD COLUMN IF NOT EXISTS "answers" jsonb;
ALTER TABLE "public"."job_queue" ADD COLUMN IF NOT EXISTS "random_pick" boolean DEFAULT false NOT NULL;
COMMENT ON COLUMN "public"."job_queue"."place_fit" IS 'How likely the person can take a job in this place, 0 to 1. Clearly wrong places are never opened.';
COMMENT ON COLUMN "public"."job_queue"."answers" IS 'The sorter''s answers about the post, so the score can be worked out again without asking.';
COMMENT ON COLUMN "public"."job_queue"."random_pick" IS 'Read although its title ranked low, to see how many good jobs the title order misses.';

ALTER TABLE "public"."scraper_cooldowns" ADD COLUMN IF NOT EXISTS "read_limit" smallint;
ALTER TABLE "public"."scraper_cooldowns" ADD COLUMN IF NOT EXISTS "limit_day" date;
ALTER TABLE "public"."scraper_cooldowns" ADD COLUMN IF NOT EXISTS "pushed_back" boolean DEFAULT false NOT NULL;
COMMENT ON COLUMN "public"."scraper_cooldowns"."read_limit" IS 'Job pages that may be opened on limit_day. Halved the day after the site pushed back, then raised step by step.';

-- ============================================================================
-- Close jobs (mirrors migration 20261226_04_maybe_jobs)
-- ============================================================================
-- Close jobs have job_state 'maybe'. Every list and count asks for 'new', so they stay out of them.
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "maybe_reason" text;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "moved_to_list_at" timestamp with time zone;
COMMENT ON COLUMN "public"."jobs"."maybe_reason" IS 'Why the job is only a maybe, in plain words.';
COMMENT ON COLUMN "public"."jobs"."moved_to_list_at" IS 'When the user moved the job from Maybe to the list. Nothing but the user moves it after that.';
-- Mirrors migration 20261226_05_maybe_since
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "maybe_since" timestamp with time zone;
COMMENT ON COLUMN "public"."jobs"."maybe_since" IS 'When the user put the job in Maybe. Empty when a visit put it there. Only the user moves it after that.';

CREATE OR REPLACE FUNCTION "public"."get_dashboard_stats"(
    "p_today_start" timestamp with time zone,
    "p_today_end" timestamp with time zone
) RETURNS "json"
    LANGUAGE "plpgsql" STABLE
    AS $$
DECLARE
    result json;
BEGIN
    SELECT json_build_object(
        'totalNewJobs', count(*) FILTER (WHERE is_active = true AND status = 'new' AND job_state = 'new'),
        'totalAppliedJobs', count(*) FILTER (WHERE is_active = true AND status IN ('applied', 'interviewing', 'offer') AND job_state = 'new'),
        'totalTopMatches', count(*) FILTER (WHERE is_active = true AND status IN ('new', 'resume_generated') AND job_state = 'new' AND (total_score >= 50 OR (total_score IS NULL AND resume_score >= 50))),
        'expiredJobsCount', count(*) FILTER (WHERE job_state = 'expired'),
        'pendingScoreJobsCount', count(*) FILTER (WHERE is_active = true AND status = 'new' AND job_state = 'new' AND resume_score IS NULL),
        'scoredJobsCount', count(*) FILTER (WHERE is_active = true AND status IN ('new', 'resume_generated') AND job_state = 'new' AND resume_score IS NOT NULL),
        'customResumeJobsCount', count(*) FILTER (WHERE is_active = true AND customized_resume_id IS NOT NULL),
        'noCustomResumeJobsCount', count(*) FILTER (WHERE is_active = true AND job_state = 'new' AND customized_resume_id IS NULL),
        'scoredWithOriginalResumeCount', count(*) FILTER (WHERE is_active = true AND status = 'new' AND job_state = 'new' AND resume_score IS NOT NULL AND resume_score_stage = 'initial'),
        'scoredWithCustomResumeCount', count(*) FILTER (WHERE is_active = true AND status IN ('new', 'resume_generated') AND job_state = 'new' AND resume_score IS NOT NULL AND resume_score_stage = 'custom'),
        'linkedInJobsCount', count(*) FILTER (WHERE is_active = true AND job_state = 'new' AND provider = 'linkedin'),
        'careersFutureJobsCount', count(*) FILTER (WHERE is_active = true AND job_state = 'new' AND provider = 'careers_future'),
        'remoteOkJobsCount', count(*) FILTER (WHERE is_active = true AND job_state = 'new' AND provider = 'remote_ok'),
        'atsJobsCount', count(*) FILTER (WHERE is_active = true AND job_state = 'new' AND provider IN ('greenhouse', 'lever', 'ashby')),
        'appliedTodayCount', count(*) FILTER (WHERE is_active = true AND status IN ('applied', 'interviewing', 'offer') AND job_state = 'new' AND application_date >= p_today_start AND application_date < p_today_end)
    )
    INTO result
    FROM "public"."jobs";

    RETURN result;
END;
$$;

-- ============================================================================
-- Migration seed: runs LAST so versions are only recorded after all DDL above succeeded.
-- ============================================================================
-- This script already contains the cumulative DDL for all migrations up to this release,
-- so record them as applied. Without this seed, fresh installs would immediately report
-- pending migrations and show a false-positive "Database Update Available" banner.
INSERT INTO "public"."schema_migrations" ("version")
VALUES ('20261029_01_migration_booster_and_interest_filter'),
       ('20261101_01_applied_jobs_tracking'),
       ('20261102_01_schedule_timezone_and_timing'),
       ('20261103_01_automation_runs_telemetry'),
       ('20261103_02_cover_letters'),
       ('20261109_01_dream_job_enhancements'),
       ('20261110_01_composite_score_and_dream_gating'),
       ('20261110_02_job_search_mode_and_strategy'),
       ('20261110_03_company_profiles_and_grounded_scoring'),
       ('20261110_04_realtime_jobs_publication'),
       ('20261110_05_dashboard_stats_ats_remoteok'),
       ('20261114_01_heal_tailored_jobs_status'),
       ('20261127_01_company_intel_v2_pulse_and_dossier'),
       ('20261130_01_linkedin_smart_funnel_settings'),
       ('20261202_01_llm_gateway_base_url'),
       ('20261206_01_custom_resume_sections'),
       ('20261206_02_tailoring_freedom_and_metadata'),
       ('20261206_03_automation_mode_and_fork_metadata'),
       ('20261206_04_realtime_automation_runs'),
       ('20261212_01_lockdown_anon_access'),
       ('20261212_02_job_score_attempts'),
       ('20261216_01_retire_deepseek_v4p1_flash'),
       ('20261217_01_daily_apply_sprint_and_habits'),
       ('20261217_02_application_journey'),
       ('20261218_01_screening_questions_and_answer_library'),
       ('20261218_02_jobs_scored_at'),
       ('20261221_01_data_moved_to_local_marker'),
       ('20261221_02_scraper_cooldowns'),
       ('20261221_03_job_sightings'),
       ('20261223_01_search_plans'),
       ('20261224_01_plan_interviews'),
       ('20261225_01_appearance_settings'),
       ('20261226_01_sorter_settings'),
       ('20261226_02_job_queue'),
       ('20261226_03_queue_visits'),
       ('20261226_04_maybe_jobs'),
       ('20261226_05_maybe_since')
ON CONFLICT ("version") DO NOTHING;
