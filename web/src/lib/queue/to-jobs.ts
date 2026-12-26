import type { SupabaseClient } from "@supabase/supabase-js";
import { MAYBE_DAYS } from "@/lib/jobs/maybe";
import { ACTIVE_UNAPPLIED_STATUSES } from "@/lib/jobs/statuses";
import type { JobScore } from "@/lib/scoring/from-answers";
import { MAX_SCORE_ATTEMPTS } from "@/lib/scoring/score-one";
import { jobRow } from "@/lib/scraper/supabase-utils";
import type { ScrapedJob } from "@/lib/scraper/types";

/**
 * From the queue to the app: good jobs go on the list, close ones to Maybe. A job the user has
 * touched is never changed here.
 */

function check(error: { message: string } | null, doing: string): void {
  if (error) throw new Error(`Couldn't ${doing}: ${error.message}`);
}

/** What a score writes to a job. */
export const scoreColumns = (score: Omit<JobScore, "verdict" | "reason">, now: Date) => ({
  resume_score: score.resume_score,
  dream_score: score.dream_score,
  total_score: score.total_score,
  score_breakdown: score.score_breakdown,
  resume_score_stage: "initial",
  scored_at: now.toISOString(),
  score_attempts: 0,
  last_score_error: null,
});

/** Jobs in Maybe that the user hasn't passed on, moved to the list or applied to. */
const untouchedMaybes = (supabase: SupabaseClient, values: Record<string, unknown>) =>
  supabase.from("jobs").update(values).eq("job_state", "maybe").in("status", ACTIVE_UNAPPLIED_STATUSES).is("is_interested", null).is("moved_to_list_at", null);

/** Saves a checked job. Doing it twice changes nothing, so a visit may stop at any point. */
export async function saveCheckedJob(supabase: SupabaseClient, post: ScrapedJob, score: JobScore, now: Date = new Date()): Promise<void> {
  const { verdict, reason } = score;
  const jobId = String(post.job_id);
  const state = verdict === "good" ? { job_state: "new", maybe_reason: null } : { job_state: "maybe", maybe_reason: reason };

  if (verdict !== "no") {
    const { data, error } = await supabase
      .from("jobs")
      .upsert({ ...jobRow(post, now), ...scoreColumns(score, now), ...state }, { onConflict: "job_id", ignoreDuplicates: true })
      .select("job_id");
    check(error, "save a job");
    if (data?.length) return;
  }
  // It was a maybe before the plan changed. On the list, or touched, it stays as it is.
  const { error } = await untouchedMaybes(supabase, verdict === "no" ? { is_active: false } : { ...scoreColumns(score, now), ...state }).eq("job_id", jobId).is("maybe_since", null);
  check(error, "update a job in Maybe");
}

/** Takes jobs out of Maybe that the user did nothing with. They are hidden, not deleted. */
export async function clearOldMaybes(supabase: SupabaseClient, now: Date = new Date()): Promise<void> {
  const before = new Date(now.getTime() - MAYBE_DAYS * 86_400_000).toISOString();
  const { error } = await untouchedMaybes(supabase, { is_active: false })
    .eq("is_active", true)
    .or(`maybe_since.lt.${before},and(maybe_since.is.null,scraped_at.lt.${before})`);
  check(error, "clear old jobs from Maybe");
}

export interface UnscoredJob extends ScrapedJob {
  score_attempts: number | null;
}

/** Jobs on the list that have no score yet, such as an import while the AI wasn't available. */
export async function listUnscored(supabase: SupabaseClient, limit: number): Promise<UnscoredJob[]> {
  const { data, error } = await supabase
    .from("jobs")
    .select("job_id, company, job_title, level, location, description, provider, salary_min, salary_max, salary_currency, salary_period, score_attempts")
    .eq("is_active", true)
    .eq("job_state", "new")
    .eq("status", "new")
    .is("resume_score", null)
    .not("description", "is", null)
    .or("is_interested.is.null,is_interested.eq.true")
    .or(`score_attempts.is.null,score_attempts.lt.${MAX_SCORE_ATTEMPTS}`)
    .order("scraped_at", { ascending: false })
    .limit(limit);
  check(error, "list jobs without a score");
  return (data ?? []) as UnscoredJob[];
}

/** Scores a job that is on the list already. It stays there, whatever the score. */
export async function saveScore(supabase: SupabaseClient, jobId: string, score: JobScore, now: Date = new Date()): Promise<void> {
  const { error } = await supabase.from("jobs").update(scoreColumns(score, now)).eq("job_id", jobId).is("resume_score", null);
  check(error, "save a score");
}

export async function noteFailedScore(supabase: SupabaseClient, job: UnscoredJob, message: string): Promise<void> {
  const { error } = await supabase
    .from("jobs")
    .update({ score_attempts: (job.score_attempts ?? 0) + 1, last_score_error: message.slice(0, 500) })
    .eq("job_id", job.job_id);
  check(error, "note a failed score");
}
