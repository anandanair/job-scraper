import type { SupabaseClient } from "@supabase/supabase-js";
import { isRunAlive, STALE_RUNNING_MS } from "@/lib/activity/runHealth";
import type { AutomationWorkflowId } from "@/types";

/**
 * A run that is going now, on this computer, another one or GitHub. The lock file only covers one
 * install, so runs that share a database look here. A run that crashed is still marked as running,
 * but no longer says it is alive. Null as well when the history can't be read.
 */
export async function findRunInFlight(
  supabase: SupabaseClient,
  { workflows, now = Date.now() }: { workflows?: AutomationWorkflowId[]; now?: number } = {}
): Promise<{ workflow_name: string; started_at: string } | null> {
  let query = supabase
    .from("automation_runs")
    .select("workflow_name, status, started_at, metrics")
    .eq("status", "running")
    .gte("started_at", new Date(now - STALE_RUNNING_MS).toISOString());
  if (workflows) query = query.in("workflow_id", workflows);
  const { data, error } = await query;
  return error ? null : (data.find((run) => isRunAlive(run, now)) ?? null);
}
