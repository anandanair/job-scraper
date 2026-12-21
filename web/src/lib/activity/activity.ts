/**
 * What Shortlisted is doing in the background, in plain words: groups recent automation_runs
 * rows into one "session" (e.g. find → score → tailor → clean up) for the Live activity panel
 * and the dashboard banner. Each step is a run report (runReport.ts). Pure, so the API route
 * and tests share it.
 */
import type { FirstRunProgress } from "@/lib/setup/firstRunProgress";
import type { StepProgress } from "./stepProgress";
import { RunReport, RunReportInput, RunStatus, RunWorkflowId, buildRunReport } from "./runReport";

export type ActivityWorkflowId = RunWorkflowId;
export type ActivityStepStatus = RunStatus;

/** Runs further apart than this belong to different sessions. */
export const SESSION_GAP_MS = 3 * 60 * 1000;
/** Re-exported for the API route's time window. */
export { STALE_RUNNING_MS } from "./runHealth";
/** A finished session stays visible this long (so the panel can show "All done"). */
export const RECENT_SESSION_MS = 15 * 60 * 1000;

export type ActivityRunInput = RunReportInput;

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
  /** Plain-language reason when the step failed or stopped. */
  reason: string | null;
  /** The full plain-language description of this run. */
  report: RunReport;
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

function endOf(report: RunReport, now: number): number {
  if (report.status === "running") return now;
  return Date.parse(report.finishedAt || report.startedAt);
}

/** Groups the latest runs into one session and describes it. `runs` can be in any order. */
export function buildActivity(runs: ActivityRunInput[], now: number): Activity {
  const reports = runs
    .filter((r) => Number.isFinite(Date.parse(r.started_at)))
    .map((r) => buildRunReport(r, now))
    .filter((r): r is RunReport => r !== null)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  if (reports.length === 0) return EMPTY;

  // Walk back from the newest run while each run started soon after the previous one ended.
  const session: RunReport[] = [reports[reports.length - 1]];
  for (let i = reports.length - 2; i >= 0; i--) {
    if (Date.parse(session[0].startedAt) - endOf(reports[i], now) > SESSION_GAP_MS) break;
    session.unshift(reports[i]);
  }

  const steps: ActivityStep[] = session.map((report) => ({
    runId: report.runId,
    workflowId: report.workflowId,
    label: report.title,
    status: report.status,
    startedAt: report.startedAt,
    finishedAt: report.finishedAt,
    progress: report.progress,
    firstRun: report.firstRun,
    reason: report.status === "failed" ? report.reason : null,
    report,
  }));

  const running = steps.filter((s) => s.status === "running");
  const active = running.length > 0;
  const last = steps[steps.length - 1];
  if (!active && now - endOf(last.report, now) > RECENT_SESSION_MS) return EMPTY;

  const current = running[running.length - 1] ?? last;
  return { active, steps, current, etaAt: active ? current.report.etaAt : null };
}
