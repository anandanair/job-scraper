import type { SupabaseClient } from "@supabase/supabase-js";
import { isPausedForPlan, PLAN_PAUSED_MESSAGE } from "@/lib/plan/gate";
import { getPlanState } from "@/lib/plan/store";
import type { PlanSourceId } from "@/lib/plan/types";
import type { AutomationWorkflowId } from "@/types";
import { isDataMovedAway } from "./cloudGate";
import { findRunInFlight } from "./run-in-flight";

/**
 * Looking for jobs on GitHub. The workflow file (.github/workflows/scrape_jobs.yml) starts every
 * hour and is kept as it is: GitHub doesn't let a fork change its own workflow files, so a new
 * version of it would stop the daily update of every fork. It asks whether to run, then which of
 * its four jobs to start. One of them makes the whole visit, for every site in the plan.
 */

const SEARCHES: AutomationWorkflowId[] = ["visit", "first_run", "scrape_jobs"];

export interface GithubDecision {
  run: boolean;
  reason: string;
}

const skip = (reason: string): GithubDecision => ({ run: false, reason });

/** `byHand`: someone pressed "Run workflow", so it runs whatever Settings says about where it runs. */
export async function decideGithubVisit(supabase: SupabaseClient, { byHand, now = Date.now() }: { byHand: boolean; now?: number }): Promise<GithubDecision> {
  if (await isDataMovedAway(supabase)) return skip("Your data was moved to your computer.");
  const { data: settings, error } = await supabase
    .from("app_settings")
    .select("automation_mode, setup_completed")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Couldn't read your settings: ${error.message}`);
  if (!byHand) {
    if (settings?.setup_completed === false) return skip("Setup isn't finished yet.");
    if (settings?.automation_mode === "local") return skip("Your computer looks for jobs. You can change that in Settings, under Finding Jobs.");
    if (settings?.automation_mode === "manual") return skip("Settings says to look for jobs only when you ask.");
  }
  if ((await isPausedForPlan(supabase, { now })).paused) return skip(PLAN_PAUSED_MESSAGE);
  if (await findRunInFlight(supabase, { workflows: SEARCHES, now })) return skip("Shortlisted is already looking for jobs.");
  return { run: true, reason: byHand ? "You started it." : "The hourly visit." };
}

const SITES: PlanSourceId[] = ["linkedin", "careers_future", "ats", "remote_ok"];

/** The job in the workflow file that makes the visit: the first site that is on, so its name fits. */
export async function workflowJobForVisit(supabase: SupabaseClient): Promise<PlanSourceId> {
  const state = await getPlanState(supabase);
  const on = state.status === "active" ? state.active.plan.sources.filter((s) => s.enabled).map((s) => s.id) : [];
  return SITES.find((site) => on.includes(site)) ?? "linkedin";
}

/** The answers in the form the workflow file reads them. */
export const workflowFlags = (site: PlanSourceId): string[] => SITES.map((id) => `include_${id}=${id === site}`);
