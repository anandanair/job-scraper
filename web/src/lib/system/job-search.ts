import type { AutomationWorkflowId } from "@/types";
import { type ActivityRunInput, buildActivity, STALE_RUNNING_MS } from "@/lib/activity/activity";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";
import { decidePlan } from "@/lib/plan/gate";
import { getPlanState } from "@/lib/plan/store";
import { isServerlessEnvironment } from "./local-scheduler";
import { pruneDeadProcesses, runningProcesses, startWorkflow, stopWorkflow, WorkflowError } from "./workflow-runner";

/**
 * "Find new jobs": looks for jobs, then scores them, within today's saved limits. It takes no
 * options on purpose: this is what a paired phone may start, and a phone must not be able to choose
 * which task runs or go past the limits.
 */
const STEPS: AutomationWorkflowId[] = ["scrape_jobs", "score_jobs"];

interface JobSearch {
  startedAt: string;
  step: AutomationWorkflowId | null;
  stopped: boolean;
}

// On globalThis so every route sees the same search.
const shared = globalThis as unknown as { shortlistedJobSearch?: JobSearch | null };

/** The search running now, or null. */
export function getJobSearch(): { startedAt: string } | null {
  pruneDeadProcesses();
  const search = shared.shortlistedJobSearch;
  return search ? { startedAt: search.startedAt } : null;
}

/** Anything the database shows as running: a scheduled run, GitHub, or another install. */
async function isAnythingRunning(): Promise<boolean> {
  const since = new Date(Date.now() - STALE_RUNNING_MS).toISOString();
  const { data, error } = await createSupabaseStaticClient()
    .from("automation_runs")
    .select("id, workflow_id, status, started_at, completed_at, summary, error_message, errors_list, metrics")
    .eq("status", "running")
    .gte("started_at", since);
  if (error) throw error;
  return buildActivity((data || []) as ActivityRunInput[], Date.now()).active;
}

const ALREADY_RUNNING = "Shortlisted is already busy finding or scoring jobs. Wait until it's done.";

/** Starts a search. Throws WorkflowError when it can't. */
export async function startJobSearch(): Promise<{ startedAt: string }> {
  if (isServerlessEnvironment()) {
    throw new WorkflowError("Searching from here needs Shortlisted running on your computer.", 501);
  }
  if (!isSupabaseConfigured()) throw new WorkflowError("Your database isn't connected yet.", 503);
  pruneDeadProcesses();
  if (shared.shortlistedJobSearch || runningProcesses.size > 0) throw new WorkflowError(ALREADY_RUNNING, 409);

  // Claimed before the first wait, so two taps can't start two searches.
  const search: JobSearch = { startedAt: new Date().toISOString(), step: null, stopped: false };
  shared.shortlistedJobSearch = search;
  try {
    if (decidePlan(await getPlanState(createSupabaseStaticClient()), false) === "paused") {
      throw new WorkflowError("Review and approve your search plan first.", 409);
    }
    if (await isAnythingRunning()) throw new WorkflowError(ALREADY_RUNNING, 409);
    if (!search.stopped) runStep(search, 0);
  } catch (err) {
    finish(search);
    throw err;
  }
  return { startedAt: search.startedAt };
}

function runStep(search: JobSearch, index: number) {
  search.step = STEPS[index];
  startWorkflow(STEPS[index], {
    // Like the scheduled run, scoring still happens when a search had trouble: jobs are saved as they're found.
    onExit: ({ stopped }) => {
      if (stopped || search.stopped || index + 1 >= STEPS.length) return finish(search);
      try {
        runStep(search, index + 1);
      } catch (err) {
        console.warn("[JobSearch] Could not start the next step:", err);
        finish(search);
      }
    },
  });
}

function finish(search: JobSearch) {
  if (shared.shortlistedJobSearch === search) shared.shortlistedJobSearch = null;
}

/** Stops the whole search, whichever step it's on. False when none is running. */
export async function stopJobSearch(): Promise<boolean> {
  const search = shared.shortlistedJobSearch;
  if (!search) return false;
  search.stopped = true;
  if (search.step) await stopWorkflow(search.step);
  finish(search);
  return true;
}
