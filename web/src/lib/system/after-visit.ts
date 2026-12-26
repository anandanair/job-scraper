import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfTodayIso } from "@/lib/daily-limits";
import { listWaitingForResume, resumesLeftToday } from "@/lib/tailoring/tailor-job";

/**
 * What the hourly task does after a visit. Both are worked out from the run history, because the
 * task starts fresh every hour.
 */

/** Older jobs are checked once a day. */
export async function closedJobsCheckDue(supabase: SupabaseClient, timezone: string | null | undefined, now: Date = new Date()): Promise<boolean> {
  const { data, error } = await supabase
    .from("automation_runs")
    .select("id")
    .eq("workflow_id", "job_manager")
    .gte("started_at", startOfTodayIso(timezone, now))
    .limit(1);
  if (error) throw new Error(`Couldn't read the run history: ${error.message}`);
  return data.length === 0;
}

/** After tailoring failed, it waits this long, so a wrong key isn't tried every hour. */
const TAILOR_AGAIN_MS = 6 * 3_600_000;

/** Jobs the user is interested in still need a resume, and today's limit allows one. */
export async function tailoringDue(supabase: SupabaseClient, now: Date = new Date()): Promise<boolean> {
  const { left } = await resumesLeftToday(supabase);
  if ((await listWaitingForResume(supabase, Math.min(left, 1))).length === 0) return false;
  const { data, error } = await supabase
    .from("automation_runs")
    .select("status, metrics")
    .eq("workflow_id", "customize_resumes")
    .gte("started_at", new Date(now.getTime() - TAILOR_AGAIN_MS).toISOString());
  if (error) throw new Error(`Couldn't read the run history: ${error.message}`);
  return !data.some(({ status, metrics }) => status === "failed" || Number((metrics as { failed_count?: number } | null)?.failed_count) > 0);
}

/** Whether the history needs nothing new: the last visit in it had the same problems, or none as well. */
export async function alreadyReported(supabase: SupabaseClient, problems: string[], timezone: string | null | undefined, now: Date = new Date()): Promise<boolean> {
  const { data, error } = await supabase
    .from("automation_runs")
    .select("metrics")
    .eq("workflow_id", "visit")
    .neq("status", "running")
    .gte("started_at", startOfTodayIso(timezone, now))
    .order("started_at", { ascending: false })
    .limit(1);
  if (error) return false;
  const told = (data[0]?.metrics as { visit?: { problems?: string[] } } | null)?.visit?.problems ?? [];
  return problems.length === told.length && problems.every((problem) => told.includes(problem));
}
