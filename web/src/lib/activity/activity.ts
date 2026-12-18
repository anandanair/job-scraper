/**
 * What JobTrack is doing in the background, in plain words: groups recent automation_runs
 * rows into one "session" (e.g. find → score → tailor → clean up) for the Live activity panel
 * and the dashboard banner. Pure, so the API route and tests share it.
 */
import { friendlyRunError } from "@/lib/setup/firstRun";
import { FirstRunProgress, readFirstRunProgress } from "@/lib/setup/firstRunProgress";
import { StepProgress, readStepProgress } from "./stepProgress";

export type ActivityWorkflowId = "first_run" | "scrape_jobs" | "score_jobs" | "customize_resumes" | "job_manager";
export type ActivityStepStatus = "running" | "done" | "failed" | "stopped";

export const ACTIVITY_LABELS: Record<ActivityWorkflowId, { running: string; done: string }> = {
  first_run: { running: "Finding your first jobs", done: "First jobs found" },
  scrape_jobs: { running: "Finding new jobs", done: "Found new jobs" },
  score_jobs: { running: "Scoring jobs", done: "Scored jobs" },
  customize_resumes: { running: "Tailoring resumes", done: "Tailored resumes" },
  job_manager: { running: "Checking older jobs", done: "Checked older jobs" },
};

/** Runs further apart than this belong to different sessions. */
export const SESSION_GAP_MS = 3 * 60 * 1000;
/** A "running" row older than this is treated as stopped (the process likely died). */
export const STALE_RUNNING_MS = 3 * 60 * 60 * 1000;
/** A finished session stays visible this long (so the panel can show "All done"). */
export const RECENT_SESSION_MS = 15 * 60 * 1000;

export interface ActivityRunInput {
  id: string;
  workflow_id: string;
  status: string;
  started_at: string;
  completed_at?: string | null;
  summary?: string | null;
  error_message?: string | null;
  errors_list?: unknown;
  metrics?: unknown;
}

export interface ActivityStep {
  runId: string;
  workflowId: ActivityWorkflowId;
  label: string;
  status: ActivityStepStatus;
  startedAt: string;
  finishedAt: string | null;
  /** Live progress (find, score, tailor, clean up). */
  progress: StepProgress | null;
  /** Live progress of the quick first batch after setup. */
  firstRun: FirstRunProgress | null;
  /** Plain-language reason when the step failed. */
  reason: string | null;
}

export interface Activity {
  /** Something is running right now. */
  active: boolean;
  /** Steps of the latest session, oldest first. */
  steps: ActivityStep[];
  /** The step running now, or the last one. */
  current: ActivityStep | null;
  /** When the running step is expected to finish. */
  etaAt: string | null;
}

const EMPTY: Activity = { active: false, steps: [], current: null, etaAt: null };

function isActivityWorkflow(id: string): id is ActivityWorkflowId {
  return id in ACTIVITY_LABELS;
}

function toStatus(run: ActivityRunInput, now: number): ActivityStepStatus {
  if (run.status === "running") {
    return now - Date.parse(run.started_at) > STALE_RUNNING_MS ? "stopped" : "running";
  }
  if (run.status === "failed") return "failed";
  if (run.status === "stopped") return "stopped";
  return "done";
}

function runText(run: ActivityRunInput): string {
  const list = Array.isArray(run.errors_list) ? run.errors_list.join(" ") : "";
  return [run.error_message, run.summary, list].filter(Boolean).join(" ");
}

function endOf(run: ActivityRunInput, status: ActivityStepStatus, now: number): number {
  if (status === "running") return now;
  return Date.parse(run.completed_at || run.started_at);
}

/** Groups the latest runs into one session and describes it. `runs` can be in any order. */
export function buildActivity(runs: ActivityRunInput[], now: number): Activity {
  const relevant = runs
    .filter((r) => isActivityWorkflow(r.workflow_id) && Number.isFinite(Date.parse(r.started_at)))
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  if (relevant.length === 0) return EMPTY;

  // Walk back from the newest run while each run started soon after the previous one ended.
  const session: ActivityRunInput[] = [relevant[relevant.length - 1]];
  for (let i = relevant.length - 2; i >= 0; i--) {
    const prev = relevant[i];
    const next = session[0];
    const prevEnd = endOf(prev, toStatus(prev, now), now);
    if (Date.parse(next.started_at) - prevEnd > SESSION_GAP_MS) break;
    session.unshift(prev);
  }

  const steps: ActivityStep[] = session.map((run) => {
    const workflowId = run.workflow_id as ActivityWorkflowId;
    const status = toStatus(run, now);
    const labels = ACTIVITY_LABELS[workflowId];
    return {
      runId: run.id,
      workflowId,
      label: status === "running" ? labels.running : labels.done,
      status,
      startedAt: run.started_at,
      finishedAt: status === "running" ? null : run.completed_at || null,
      progress: readStepProgress(run.metrics),
      firstRun: workflowId === "first_run" ? readFirstRunProgress(run.metrics) : null,
      reason: status === "failed" ? friendlyRunError(runText(run)) : null,
    };
  });

  const running = steps.filter((s) => s.status === "running");
  const active = running.length > 0;
  const last = steps[steps.length - 1];
  if (!active && now - endOf(session[session.length - 1], last.status, now) > RECENT_SESSION_MS) return EMPTY;

  const current = running[running.length - 1] ?? last;
  const etaAt = active ? current.progress?.etaAt ?? current.firstRun?.etaAt ?? null : null;
  return { active, steps, current, etaAt };
}
