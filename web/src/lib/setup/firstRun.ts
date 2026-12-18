/**
 * First run after setup: works out what to show on the "Finding your first jobs" screen
 * and the dashboard banner from the pipeline's automation_runs rows and job counts.
 * Pure and shared by the API route and client components.
 */

/** localStorage: ISO time the first run started (lets a refresh resume the progress screen). */
export const FIRST_RUN_SINCE_KEY = "jobtrack:first-run-since";
/** localStorage: user chose "Fix later in Resume Studio" during setup. */
export const RESUME_REVIEW_PENDING_KEY = "jobtrack:resume-review-pending";

/** How many scored jobs count as "your first matches are ready". */
export const FIRST_MATCHES_TARGET = 5;
/** No scrape run row after this long means the run never started. */
export const START_TIMEOUT_MS = 3 * 60 * 1000;
/** The dashboard banner stops following the run after this long. */
export const BANNER_MAX_AGE_MS = 2 * 60 * 60 * 1000;

export type FirstRunStage = "searching" | "scoring" | "ready" | "no_jobs" | "failed";

export interface FirstRunRun {
  workflow_id: string;
  status: string; // running | success | warning | failed | stopped
  error_message?: string | null;
  summary?: string | null;
  errors_list?: unknown;
}

export interface FirstRunInput {
  since: string;
  now: number;
  runs: FirstRunRun[];
  found: number;
  scored: number;
  scoreLimit?: number | null;
}

export interface FirstRunStatus {
  stage: FirstRunStage;
  found: number;
  scored: number;
  scoreTarget: number;
  /** True while later pipeline steps (scoring the rest, tailoring, cleanup) are still going. */
  stillWorking: boolean;
  /** Plain-language reason when stage is "failed". */
  reason?: string;
}

const FINISHED = new Set(["success", "warning", "failed", "stopped"]);

function latestRun(runs: FirstRunRun[], workflowId: string): FirstRunRun | undefined {
  // Rows come newest first from the API; the newest one for each worker is the one that matters.
  return runs.find((r) => r.workflow_id === workflowId);
}

function runText(run: FirstRunRun | undefined): string {
  if (!run) return "";
  const list = Array.isArray(run.errors_list) ? run.errors_list.join(" ") : "";
  return [run.error_message, run.summary, list].filter(Boolean).join(" ");
}

/** Maps raw worker errors to a reason people can act on. */
export function friendlyRunError(raw: string | null | undefined): string {
  const m = (raw || "").toLowerCase();
  if (/429|quota|rate limit|resource.?exhausted|too many requests/.test(m)) {
    return "Your AI key hit its usage limit for now. Wait a few minutes, or check your plan, then try again.";
  }
  if (/api key|401|403|unauthori[sz]ed|permission denied|invalid key/.test(m)) {
    return "Your AI key was refused. Check it in Settings → AI, then try again.";
  }
  if (/enotfound|econnrefused|etimedout|fetch failed|network|getaddrinfo/.test(m)) {
    return "JobTrack couldn't reach the internet. Check your connection and try again.";
  }
  if (/linkedin|blocked|captcha|999/.test(m)) {
    return "The job site blocked the search for now. Try again in a few minutes.";
  }
  return "Something went wrong while looking for jobs. Try again, or open the dashboard and run it later.";
}

export function deriveFirstRunStatus(input: FirstRunInput): FirstRunStatus {
  const found = Math.max(0, input.found);
  const scored = Math.max(0, input.scored);
  const limit = input.scoreLimit && input.scoreLimit > 0 ? input.scoreLimit : FIRST_MATCHES_TARGET;
  const scoreTarget = Math.max(1, Math.min(FIRST_MATCHES_TARGET, found || FIRST_MATCHES_TARGET, limit));

  const scrape = latestRun(input.runs, "scrape_jobs");
  const score = latestRun(input.runs, "score_jobs");
  const manager = latestRun(input.runs, "job_manager");
  const elapsed = input.now - new Date(input.since).getTime();
  const pipelineDone = Boolean(manager && FINISHED.has(manager.status));
  const base = { found, scored, scoreTarget };

  if (!scrape) {
    if (elapsed > START_TIMEOUT_MS) {
      return {
        ...base,
        stage: "failed",
        stillWorking: false,
        reason: "The search didn't start. Make sure JobTrack is still open, then try again.",
      };
    }
    return { ...base, stage: "searching", stillWorking: true };
  }

  if (!FINISHED.has(scrape.status)) {
    return { ...base, stage: "searching", stillWorking: true };
  }

  if (found === 0) {
    if (scrape.status === "failed") {
      return { ...base, stage: "failed", stillWorking: false, reason: friendlyRunError(runText(scrape)) };
    }
    return { ...base, stage: "no_jobs", stillWorking: false };
  }

  if (scored >= scoreTarget) {
    return { ...base, stage: "ready", stillWorking: !pipelineDone };
  }

  if (!score || !FINISHED.has(score.status)) {
    return { ...base, stage: "scoring", stillWorking: true };
  }

  // Scoring finished short of the target: show whatever got scored, or explain why nothing did.
  if (scored > 0) {
    return { ...base, stage: "ready", stillWorking: !pipelineDone };
  }
  return { ...base, stage: "failed", stillWorking: false, reason: friendlyRunError(runText(score)) };
}

/** Whether the dashboard banner should still follow this run. */
export function shouldShowFirstRunBanner(since: string | null, now: number, status: FirstRunStatus | null): boolean {
  if (!since) return false;
  const startedAt = new Date(since).getTime();
  if (!Number.isFinite(startedAt) || now - startedAt > BANNER_MAX_AGE_MS) return false;
  if (!status) return true;
  return status.stillWorking && status.stage !== "failed" && status.stage !== "no_jobs";
}
