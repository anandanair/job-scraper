import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { remainingToday, resolveDailyLimits, startOfTodayIso } from "@/lib/daily-limits";
import { customizeResumeWithLLM } from "@/lib/llm";
import { headlineAfterTailoring } from "@/lib/scoring";
import { loadBaseResume, loadScoringSettings, scoreTailoredResume } from "@/lib/scoring/score-one";
import { getActiveResumeStyle, updateJobById } from "@/lib/supabase/queries";
import type { Job, Resume, TailoringPreferences } from "@/types";

/** Tailoring a resume for one job, from the button, after "Interested", and in the background. */

export class TailorError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "TailorError";
  }
}

export interface TailoredJob {
  job: Job;
  resumeId: string;
  resume: Resume;
}

async function loadJob(supabase: SupabaseClient, jobId: string): Promise<Job> {
  const { data, error } = await supabase.from("jobs").select("*").eq("job_id", jobId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new TailorError("Job not found", 404);
  return data as Job;
}

/** Still wanted, and nobody made a resume for it yet. */
const waitsForResume = (job: Job): boolean =>
  job.is_interested === true && !job.customized_resume_id && job.is_active !== false && job.status === "new";

/**
 * Writes and saves the resume, links it to the job, and works out "can you get it" again.
 * Returns null when `onlyIfWaiting` is set and the job doesn't need a resume (any more).
 */
export async function tailorJob(
  supabase: SupabaseClient,
  jobId: string,
  options: { preferences?: Partial<TailoringPreferences>; regenerate?: boolean; onlyIfWaiting?: boolean } = {}
): Promise<TailoredJob | null> {
  const job = await loadJob(supabase, jobId);
  if (options.onlyIfWaiting && !waitsForResume(job)) return null;
  if (job.is_interested === false) throw new TailorError("You passed on this job. Mark it as interested first.", 400);
  const resume = await loadBaseResume(supabase).catch(() => {
    throw new TailorError("Add your resume in Resume Studio first.", 400);
  });

  const tailored = await customizeResumeWithLLM(
    resume,
    { job_title: job.job_title, company: job.company, level: job.level ?? undefined, description: job.description || "" },
    options.preferences
  );

  // Writing takes a minute or more. The user may have changed their mind, or another device was faster.
  if (options.onlyIfWaiting && !waitsForResume(await loadJob(supabase, jobId))) return null;

  const saved = await saveResume(supabase, tailored, options.regenerate ? job.customized_resume_id : null);
  // Asking for a resume means the user wants the job. By itself it only happens for jobs they liked.
  const updates: Partial<Job> = { customized_resume_id: saved.id, ...(options.onlyIfWaiting ? {} : { is_interested: true }) };
  try {
    const score = await scoreTailoredResume({ ...(await loadScoringSettings(supabase)), resume: { ...resume, ...tailored } as Resume }, job);
    updates.resume_score = score;
    updates.resume_score_stage = "custom";
    // What the user wants hasn't changed, so the stored score for that part still counts.
    updates.total_score = headlineAfterTailoring(score, job);
  } catch (err) {
    console.warn(`[Tailoring] The new resume for ${jobId} couldn't be scored, so the old score stays:`, (err as Error).message);
  }
  const updated = await updateJobById(jobId, updates, supabase);
  return { job: updated ?? { ...job, ...updates }, resumeId: saved.id!, resume: saved };
}

async function saveResume(supabase: SupabaseClient, tailored: object, replaceId?: string | null): Promise<Resume> {
  const link = (id: string) => `/api/customized_resumes/${id}/pdf`;
  if (replaceId) {
    const { data, error } = await supabase
      .from("customized_resumes")
      .update({ ...tailored, resume_link: link(replaceId) })
      .eq("id", replaceId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(`Couldn't save the resume: ${error.message}`);
    if (data) return data as Resume; // otherwise it was deleted, and a new one is made
  }
  const id = crypto.randomUUID();
  const { data, error } = await supabase
    .from("customized_resumes")
    .insert({ id, ...tailored, resume_link: link(id), theme_config: await getActiveResumeStyle() })
    .select("*")
    .single();
  if (error) throw new Error(`Couldn't save the resume: ${error.message}`);
  return data as Resume;
}

/** Resumes that may still be tailored today, in the user's time zone, on every computer together. */
export async function resumesLeftToday(supabase: SupabaseClient): Promise<{ left: number; perDay: number }> {
  const settings = await supabase
    .from("app_settings")
    .select("jobs_to_customize_per_run, max_jobs_per_search, schedule_timezone")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (settings.error) throw new Error(settings.error.message);
  const perDay = resolveDailyLimits(settings.data).resumes;
  const { count, error } = await supabase
    .from("customized_resumes")
    .select("id", { count: "exact", head: true })
    .gte("created_at", startOfTodayIso(settings.data?.schedule_timezone));
  if (error) throw new Error(error.message);
  return { left: remainingToday(perDay, count ?? 0), perDay };
}

export type WaitingForResume = Pick<Job, "job_id" | "job_title" | "company" | "total_score">;

/** Jobs marked as interested that have no resume yet, best first. */
export async function listWaitingForResume(supabase: SupabaseClient, limit: number): Promise<WaitingForResume[]> {
  if (limit <= 0) return [];
  const { data, error } = await supabase
    .from("jobs")
    .select("job_id, job_title, company, total_score")
    .eq("is_active", true)
    .eq("status", "new")
    .eq("is_interested", true)
    .is("customized_resume_id", null)
    .order("total_score", { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as WaitingForResume[];
}
