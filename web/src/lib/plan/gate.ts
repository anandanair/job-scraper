import type { SupabaseClient } from "@supabase/supabase-js";
import { isGithubActions } from "@/lib/system/cloudGate";
import type { AutomationWorkflowId } from "@/types";
import { getPlanState, type PlanState } from "./store";

export const PLAN_PAUSED_MESSAGE = "Paused until you review your search plan. Open Shortlisted to look it over and approve it.";

/**
 * What a background run does about the plan:
 * - "plan": search and score with the approved plan.
 * - "converted": use the old settings, turned into a plan on the fly.
 * - "paused": wait for the user to approve their plan.
 */
export type PlanDecision = "plan" | "converted" | "paused";

/** Pure rule. A read error never decides anything: it throws, so the run fails and says why. */
export function decidePlan(state: PlanState, githubActions: boolean): PlanDecision {
  switch (state.status) {
    case "active":
      return "plan";
    case "error":
      throw new Error(`Could not read your search plan: ${state.message}`);
    case "update_pending":
      // There is nowhere to save a plan yet, so there is nothing the user could approve.
      return "converted";
    case "draft":
      return "paused";
    case "none":
      // GitHub gets new versions by itself; it keeps going until the user opens the updated app.
      return githubActions ? "converted" : "paused";
  }
}

/** Runs are recorded at most this often while paused, so the history doesn't fill up. */
const PAUSE_ROW_EVERY_MS = 20 * 3_600_000;

/** Adds a "skipped" row to the run history, at most one a day. True when a row was added. */
async function recordPause(supabase: SupabaseClient, now: number): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("automation_runs")
      .select("id, summary")
      .eq("status", "skipped")
      .gte("started_at", new Date(now - PAUSE_ROW_EVERY_MS).toISOString());
    if (error) return false;
    if ((data || []).some((r) => r.summary === PLAN_PAUSED_MESSAGE)) return false;
    const at = new Date(now).toISOString();
    const { error: insertError } = await supabase.from("automation_runs").insert({
      workflow_name: "Daily Job Scraper",
      workflow_id: "scrape_jobs" satisfies AutomationWorkflowId,
      status: "skipped",
      trigger_type: "schedule",
      started_at: at,
      completed_at: at,
      duration_seconds: 0,
      summary: PLAN_PAUSED_MESSAGE,
      metrics: { plan_paused: true },
    });
    return !insertError;
  } catch {
    return false;
  }
}

/**
 * True when this run must wait for the user to approve their plan (callers then stop). Logs why
 * and adds a row to the run history once a day.
 */
export async function isPausedForPlan(
  supabase: SupabaseClient,
  opts: { record?: boolean; now?: number } = {}
): Promise<{ paused: boolean; recorded: boolean }> {
  const decision = decidePlan(await getPlanState(supabase), isGithubActions());
  if (decision !== "paused") return { paused: false, recorded: false };
  console.log(`[Plan] ${PLAN_PAUSED_MESSAGE}`);
  const recorded = opts.record === false ? false : await recordPause(supabase, opts.now ?? Date.now());
  return { paused: true, recorded };
}
