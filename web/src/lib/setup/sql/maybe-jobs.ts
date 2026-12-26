/** Close jobs, kept apart from the list. Mirrored in supabase_setup/init.sql. */
export const MAYBE_JOBS_SQL = `-- Close jobs have job_state 'maybe'. Every list and count asks for 'new', so they stay out of them.
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "maybe_reason" text;
ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "moved_to_list_at" timestamp with time zone;
COMMENT ON COLUMN "public"."jobs"."maybe_reason" IS 'Why the job is only a maybe, in plain words.';
COMMENT ON COLUMN "public"."jobs"."moved_to_list_at" IS 'When the user moved the job from Maybe to the list. Nothing but the user moves it after that.';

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
$$;`;
