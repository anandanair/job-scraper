/**
 * First run after setup: works out what to show on the "Finding your first jobs" screen
 * and the dashboard banner from the pipeline's automation_runs rows and job counts.
 * The quick first batch (workflow "first_run") leads; older runs without it fall back to
 * following the normal scrape. Pure and shared by the API route and client components.
 */
import { FirstRunProgress, SiteProgress, readFirstRunProgress } from "./firstRunProgress";

/** localStorage: ISO time the first run started (lets a refresh resume the progress screen). */
export const FIRST_RUN_SINCE_KEY = "shortlisted:first-run-since";
/** localStorage: user chose "Fix later in Resume Studio" during setup. */
export const RESUME_REVIEW_PENDING_KEY = "shortlisted:resume-review-pending";

/** How many scored jobs count as "your first matches are ready". */
export const FIRST_MATCHES_TARGET = 5;
/** No scrape run row after this long means the run never started. */
export const START_TIMEOUT_MS = 3 * 60 * 1000;
/** The dashboard banner stops following the run after this long. */
export const BANNER_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/** How many top matches the ready screen shows. */
export const TOP_MATCHES_SHOWN = 3;

export type FirstRunStage = "searching" | "scoring" | "ready" | "only_maybe" | "no_jobs" | "failed";

export interface FirstRunRun {
  workflow_id: string;
  status: string; // running | success | warning | failed | stopped
  error_message?: string | null;
  summary?: string | null;
  errors_list?: unknown;
  metrics?: unknown;
}

/** A job found since the run started (newest first), for the live feed and top matches. */
export interface FirstRunJob {
  job_id: string;
  job_title: string | null;
  company: string | null;
  provider: string | null;
  total_score: number | null;
}

export interface FirstRunInput {
  since: string;
  now: number;
  runs: FirstRunRun[];
  found: number;
  scored: number;
  /** Jobs saved to Maybe since the run started. */
  maybe?: number;
  scoreLimit?: number | null;
  jobs?: FirstRunJob[];
}

export interface FirstRunStatus {
  stage: FirstRunStage;
  found: number;
  scored: number;
  maybe: number;
  scoreTarget: number;
  /** True while later pipeline steps (scoring the rest, tailoring, cleanup) are still going. */
  stillWorking: boolean;
  /** Plain-language reason when stage is "failed". */
  reason?: string;
  /** Per-site progress of the quick first batch (empty for older runs without it). */
  sites: SiteProgress[];
  /** ISO time the quick batch is expected to finish, while it runs. */
  etaAt: string | null;
  /** How many jobs the quick batch aims for. */
  batchTarget: number | null;
  /** Jobs compared with the plan so far. Null for runs before the job queue. */
  checked: number | null;
  /** The quick batch found nothing and the full search is now looking further. */
  lookingFurther: boolean;
  /** Plain-language reason scoring stopped, when it did. */
  scoringError: string | null;
  /** Jobs found so far, newest first. */
  jobs: FirstRunJob[];
  /** Best scored jobs, highest first. */
  topMatches: FirstRunJob[];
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
    return "Shortlisted couldn't reach the internet. Check your connection and try again.";
  }
  if (/linkedin|blocked|captcha|999/.test(m)) {
    return "The job site blocked the search for now. Try again in a few minutes.";
  }
  return "Something went wrong while looking for jobs. Try again, or open the dashboard and run it later.";
}

/** Best scored jobs, highest first. */
export function pickTopMatches(jobs: FirstRunJob[], count = TOP_MATCHES_SHOWN): FirstRunJob[] {
  return jobs
    .filter((j) => typeof j.total_score === "number")
    .sort((a, b) => (b.total_score as number) - (a.total_score as number))
    .slice(0, count);
}

export function deriveFirstRunStatus(input: FirstRunInput): FirstRunStatus {
  const found = Math.max(0, input.found);
  const scored = Math.max(0, input.scored);
  const limit = input.scoreLimit && input.scoreLimit > 0 ? input.scoreLimit : FIRST_MATCHES_TARGET;
  const scoreTarget = Math.max(1, Math.min(FIRST_MATCHES_TARGET, found || FIRST_MATCHES_TARGET, limit));
  const jobs = input.jobs ?? [];

  const firstBatch = latestRun(input.runs, "first_run");
  // What follows the quick batch: a visit, or the big search in versions before the job queue.
  const visit = latestRun(input.runs, "visit");
  const scrape = visit ?? latestRun(input.runs, "scrape_jobs");
  const score = latestRun(input.runs, "score_jobs");
  const manager = latestRun(input.runs, "job_manager");
  const progress: FirstRunProgress | null = readFirstRunProgress(firstBatch?.metrics);
  const elapsed = input.now - new Date(input.since).getTime();
  const pipelineDone = [manager, visit].some((run) => run && FINISHED.has(run.status));

  const base = {
    found,
    scored,
    maybe: Math.max(0, input.maybe ?? 0),
    scoreTarget,
    sites: progress?.sites ?? [],
    etaAt: null as string | null,
    batchTarget: progress?.target ?? null,
    checked: progress?.checked ?? null,
    lookingFurther: false,
    scoringError: progress?.scoringError ?? null,
    jobs,
    topMatches: pickTopMatches(jobs),
  };
  const failed = (reason: string): FirstRunStatus => ({ ...base, stage: "failed", stillWorking: false, reason });
  const ready = (): FirstRunStatus => ({ ...base, stage: "ready", stillWorking: !pipelineDone });

  // The run the screen follows: the quick first batch, or the normal scrape for older runs.
  const lead = firstBatch ?? scrape;

  if (!lead) {
    if (elapsed > START_TIMEOUT_MS) {
      return failed("The search didn't start. Make sure Shortlisted is still open, then try again.");
    }
    return { ...base, stage: "searching", stillWorking: true };
  }

  if (!FINISHED.has(lead.status)) {
    if (firstBatch && scored >= FIRST_MATCHES_TARGET) return ready();
    const stage = progress?.phase === "scoring" ? "scoring" : "searching";
    return { ...base, etaAt: progress?.etaAt ?? null, stage, stillWorking: true };
  }

  if (found === 0) {
    if (lead.status === "failed") return failed(friendlyRunError(runText(lead)));
    // Without the AI nothing can be checked, and looking further wouldn't help.
    if (progress?.scoringError) return failed(progress.scoringError);
    // The quick batch came back empty; the full search runs next and looks further.
    if (firstBatch && !(scrape && FINISHED.has(scrape.status)) && !pipelineDone) {
      return { ...base, stage: "searching", stillWorking: true, lookingFurther: true };
    }
    return { ...base, stage: base.maybe > 0 ? "only_maybe" : "no_jobs", stillWorking: false };
  }

  if (firstBatch) {
    // The quick batch scores as it goes, so once it is done whatever got scored is ready.
    if (scored > 0) return ready();
    if (progress?.scoringError) return failed(progress.scoringError);
    // Nothing scored by the batch: wait for the normal scorer, like older runs.
  } else if (scored >= scoreTarget) {
    return ready();
  }

  if (!score || !FINISHED.has(score.status)) {
    return { ...base, stage: "scoring", stillWorking: true };
  }

  // Scoring finished short of the target: show whatever got scored, or explain why nothing did.
  if (scored > 0) return ready();
  return failed(friendlyRunError(runText(score)));
}

/** Whether the dashboard banner should still follow this run. */
export function shouldShowFirstRunBanner(since: string | null, now: number, status: FirstRunStatus | null): boolean {
  if (!since) return false;
  const startedAt = new Date(since).getTime();
  if (!Number.isFinite(startedAt) || now - startedAt > BANNER_MAX_AGE_MS) return false;
  if (!status) return true;
  return status.stillWorking && status.stage !== "failed";
}
