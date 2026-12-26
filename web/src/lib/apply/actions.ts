/** Browser calls for applying to a job, shared by Home, the job page and the phone Apply screen. */
import type { HabitSnapshot } from "@/lib/habit-events";
import type { AppliedTodaySummaryItem } from "@/lib/supabase/queries";
import type { ResumeStage } from "@/lib/tailoring/stage";
import type { HabitState, Job, ScreeningVault } from "@/types";

/** No real answer came back (signal lost, app switched, link timed out): the work may still finish. */
export class LostConnectionError extends Error {
  constructor() {
    super("Couldn't reach Shortlisted. Check your connection and try again.");
  }
}

async function send<T>(url: string, method: "POST" | "PATCH", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new LostConnectionError();
  }
  const data = await res.json().catch(() => null);
  // Our own routes always answer with JSON; a bare error page comes from the link in between.
  if (data === null) throw new LostConnectionError();
  if (!res.ok) throw new Error(data?.details || data?.error || `Something went wrong (${res.status})`);
  return data as T;
}

export function markJobApplied(jobId: string): Promise<Job> {
  return send<Job>(`/api/jobs/${jobId}`, "PATCH", {
    status: "applied",
    application_date: new Date().toISOString(),
  });
}

/** Takes back "applied": the job returns to the status it had before. */
export function undoJobApplied(jobId: string, previousStatus: string | null | undefined): Promise<Job> {
  return send<Job>(`/api/jobs/${jobId}`, "PATCH", {
    status: previousStatus && previousStatus !== "applied" ? previousStatus : "new",
    application_date: null,
    follow_up_at: null,
    next_event_at: null,
    next_event_label: null,
  });
}

export interface ApplyProgress extends HabitSnapshot {
  appliedTodayJobs: AppliedTodaySummaryItem[];
  habitState: HabitState;
}

/** Counts an application towards today's goal and streak. Null when that didn't save (the job still did). */
export function recordApply(): Promise<ApplyProgress | null> {
  return send<ApplyProgress>("/api/home/habit", "POST", { action: "record_apply" }).catch(() => null);
}

/** Saves the short answers most forms ask for (notice period, work rights...). */
export async function saveScreeningVault(vault: ScreeningVault): Promise<ScreeningVault> {
  const data = await send<{ screeningVault: ScreeningVault }>("/api/home/habit", "POST", {
    action: "save_vault",
    screeningVault: vault,
  });
  return data.screeningVault;
}

export interface JobApplyStatus {
  job_id: string;
  status: Job["status"];
  is_interested: boolean | null;
  is_active: boolean;
  customized_resume_id: string | null;
  /** How a resume that starts by itself is coming along. */
  resume_stage?: ResumeStage | null;
}

/** Where some jobs stand now. Jobs that no longer exist are left out. */
export async function fetchApplyStatus(jobIds: string[]): Promise<JobApplyStatus[]> {
  const res = await fetch(`/api/jobs/apply-status?${jobIds.map((id) => `id=${encodeURIComponent(id)}`).join("&")}`);
  if (!res.ok) throw new Error("Couldn't check your jobs");
  return (await res.json()).jobs;
}

export interface TailoredResult {
  customized_resume_id: string;
  resume_link: string;
  resume_score?: Job["resume_score"];
  resume_score_stage?: Job["resume_score_stage"];
  dream_score?: Job["dream_score"];
  total_score?: Job["total_score"];
  score_breakdown?: Job["score_breakdown"];
}

/** Writes a resume for this job with AI. Takes up to a few minutes. */
export function tailorResume(jobId: string): Promise<TailoredResult> {
  return send<TailoredResult>(`/api/jobs/${jobId}/customize-resume`, "POST");
}

/** The job with its new resume and scores filled in. */
export function withTailoredResume(job: Job, data: TailoredResult): Job {
  return {
    ...job,
    is_interested: true, // asking for a resume means wanting the job
    customized_resume_id: data.customized_resume_id,
    resume_link: data.resume_link,
    customized_resumes: { id: data.customized_resume_id, resume_link: data.resume_link } as Job["customized_resumes"],
    resume_score: data.resume_score ?? job.resume_score,
    resume_score_stage: data.resume_score_stage ?? job.resume_score_stage,
    dream_score: data.dream_score !== undefined ? data.dream_score : job.dream_score,
    total_score: data.total_score !== undefined ? data.total_score : job.total_score,
    score_breakdown: data.score_breakdown ?? job.score_breakdown,
  };
}
