/**
 * One automation run described in plain words: title, status, a one-line headline, stat tiles,
 * job sites, the jobs it handled and plain notes. Used by Run history rows, the run report panel
 * and the Live activity panel. Runs from before live progress existed are described from the
 * final counts their worker stored. Pure, so it is shared and tested.
 */
import { friendlyRunError } from "@/lib/setup/firstRun";
import { FirstRunProgress, SiteProgress, readFirstRunProgress } from "@/lib/setup/firstRunProgress";
import { countsLine, type VisitCounts } from "@/lib/queue/progress";
import { ActivityItem, StepProgress, readStepProgress } from "./stepProgress";
import { isRunAlive } from "./runHealth";
import { readSearchFunnel, readSpotCheck, type SearchFunnelView, type SpotCheckView } from "./searchFunnel";

export type RunWorkflowId = "visit" | "first_run" | "scrape_jobs" | "score_jobs" | "customize_resumes" | "job_manager";
export type RunStatus = "running" | "done" | "failed" | "stopped";
/** Visual tone: "notes" is a finished run with something worth a look. */
export type RunTone = "running" | "done" | "notes" | "failed" | "stopped";

export const RUN_LABELS: Record<RunWorkflowId, { running: string; done: string; short: string }> = {
  visit: { running: "Looking for jobs", done: "Looked for jobs", short: "Find jobs" },
  first_run: { running: "Finding your first jobs", done: "First jobs found", short: "First search" },
  scrape_jobs: { running: "Finding new jobs", done: "Found new jobs", short: "Find jobs" },
  score_jobs: { running: "Scoring jobs", done: "Scored jobs", short: "Score jobs" },
  customize_resumes: { running: "Tailoring resumes", done: "Tailored resumes", short: "Tailor resumes" },
  job_manager: { running: "Checking older jobs", done: "Checked older jobs", short: "Clean up" },
};

const ITEMS_HEADING: Record<RunWorkflowId, string> = {
  visit: "Good and maybe jobs",
  first_run: "Jobs found",
  scrape_jobs: "Jobs found",
  score_jobs: "Scored jobs",
  customize_resumes: "Tailored resumes",
  job_manager: "Jobs checked",
};

const PILL: Record<RunTone, string> = {
  running: "Running",
  done: "Done",
  notes: "Done, with notes",
  failed: "Didn't finish",
  stopped: "Stopped",
};

export function isRunWorkflow(id: string): id is RunWorkflowId {
  return id in RUN_LABELS;
}

export interface RunReportInput {
  id: string;
  workflow_id: string;
  status: string;
  started_at: string;
  completed_at?: string | null;
  duration_seconds?: number | null;
  trigger_type?: string | null;
  github_run_url?: string | null;
  summary?: string | null;
  error_message?: string | null;
  errors_list?: unknown;
  warning_count?: number | null;
  metrics?: unknown;
}

export interface RunStat {
  label: string;
  value: string;
}

export interface RunReport {
  runId: string;
  workflowId: RunWorkflowId;
  title: string;
  status: RunStatus;
  tone: RunTone;
  pill: string;
  /** One sentence: what it's doing now, or what it did. */
  headline: string;
  /** Stat tiles (time left / duration is added by the UI). */
  stats: RunStat[];
  /** 0–100 for the progress bar. */
  percent: number;
  sites: SiteProgress[];
  /** The job being handled right now. */
  current: ActivityItem | null;
  /** Jobs handled, newest first. */
  items: ActivityItem[];
  itemsHeading: string;
  etaAt: string | null;
  startedAt: string;
  finishedAt: string | null;
  durationSeconds: number | null;
  /** How the run started, in plain words. */
  trigger: string;
  /** Plain-language things worth a look (rate limits, jobs that failed, other warnings). */
  notes: string[];
  /** Plain-language reason when the run failed or stopped. */
  reason: string | null;
  /** Stored before live progress existed: no job list. */
  legacy: boolean;
  /** Live progress, for callers that need more detail. */
  progress: StepProgress | null;
  firstRun: FirstRunProgress | null;
  /** What each site saw and why listings were skipped (scrape and first runs that recorded it). */
  searchFunnel: SearchFunnelView | null;
  /** Skipped jobs scored to check the filters, and any good matches it added. */
  spotCheck: SpotCheckView | null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function runText(run: RunReportInput): string {
  const list = Array.isArray(run.errors_list) ? run.errors_list.join(" ") : "";
  return [run.error_message, run.summary, list].filter(Boolean).join(" ");
}

function toStatus(run: RunReportInput, now: number): RunStatus {
  if (run.status === "running") return isRunAlive(run, now) ? "running" : "stopped";
  if (run.status === "failed") return "failed";
  if (run.status === "stopped") return "stopped";
  return "done";
}

function triggerLabel(run: RunReportInput): string {
  if (run.github_run_url) return "GitHub";
  switch (run.trigger_type) {
    case "schedule":
      return "Scheduled";
    case "workflow_dispatch":
      return "GitHub";
    case "local_cli":
      return "Command line";
    default:
      return "Started by you";
  }
}

function itemName(item: ActivityItem | null | undefined): string {
  if (!item) return "a job";
  const title = item.title ? `"${item.title}"` : "a job";
  return item.company ? `${title} at ${item.company}` : title;
}

function searchingLine(sites: SiteProgress[]): string | null {
  const active = sites.filter((s) => s.state === "searching");
  if (active.length === 1) return `${active[0].label}: ${active[0].detail || "searching"}`;
  if (active.length > 1) return `Searching ${active.map((s) => s.label).join(", ")} at once.`;
  return null;
}

function sitesDone(sites: SiteProgress[]): number {
  return sites.filter((s) => s.state !== "queued" && s.state !== "searching").length;
}

function liveHeadline(id: RunWorkflowId, p: StepProgress | null, fr: FirstRunProgress | null): string {
  switch (id) {
    case "visit":
      return searchingLine(p?.sites ?? []) || "Getting ready to look for jobs.";
    case "first_run":
      return searchingLine(fr?.sites ?? []) || "Comparing the jobs we found with your resume and plan.";
    case "scrape_jobs":
      return searchingLine(p?.sites ?? []) || "Getting ready to search.";
    case "score_jobs":
      return p?.current ? `Reading ${itemName(p.current)}.` : "Checking each new job against your resume.";
    case "customize_resumes":
      return p?.current ? `Writing a resume for ${itemName(p.current)}.` : "Writing resumes for your best matches.";
    case "job_manager":
      return p?.current ? `Checking if ${itemName(p.current)} is still open.` : "Checking which older jobs are still open.";
  }
}

/** What a visit found and checked. While it runs, that is worked out from its job sites. */
function visitCounts(m: Record<string, unknown>, p: StepProgress | null): VisitCounts & { problems: string[] } {
  const v = (m.visit && typeof m.visit === "object" ? m.visit : null) as Record<string, unknown> | null;
  const items = p?.items ?? [];
  const maybe = items.filter((i) => i.note?.startsWith("Maybe")).length;
  return {
    found: v ? num(v.found) : (p?.sites ?? []).reduce((n, s) => n + num(s.found), 0),
    checked: v ? num(v.checked) : p?.done ?? 0,
    good: v ? num(v.good) : items.length - maybe,
    maybe: v ? num(v.maybe) : maybe,
    failed: v ? num(v.failed) : p?.failed ?? 0,
    problems: Array.isArray(v?.problems) ? v.problems.filter((x): x is string => typeof x === "string") : [],
  };
}

/** Final counts, from live progress or (older runs) from the worker's stored metrics. */
function finalCounts(id: RunWorkflowId, p: StepProgress | null, fr: FirstRunProgress | null, m: Record<string, unknown>) {
  const failed = p?.failed ?? 0;
  switch (id) {
    case "visit": {
      const { good, maybe, failed: notChecked } = visitCounts(m, p);
      return { main: good, second: maybe, failed: notChecked };
    }
    case "first_run":
      return { main: fr?.saved ?? num(m.jobs_saved), second: fr?.scored ?? num(m.jobs_scored), failed: fr?.scoreFailed ?? 0 };
    case "scrape_jobs":
      return { main: p ? p.done : num(m.jobs_saved), second: 0, failed: 0 };
    case "score_jobs":
      return p
        ? { main: p.done - failed, second: 0, failed }
        : { main: num(m.successful_scores), second: 0, failed: num(m.failed_scores) };
    case "customize_resumes":
      return p
        ? { main: p.done - failed - p.items.filter((i) => i.state === "skipped").length, second: 0, failed }
        : { main: num(m.resumes_tailored), second: 0, failed: num(m.failed_count) };
    case "job_manager":
      return p
        ? {
            main: p.done,
            second: p.items.filter((i) => i.note === "Closed").length,
            failed: p.items.filter((i) => i.state === "skipped").length,
          }
        : { main: num(m.jobs_checked), second: num(m.jobs_closed), failed: num(m.inconclusive) };
  }
}

function doneHeadline(
  id: RunWorkflowId,
  c: ReturnType<typeof finalCounts>,
  p: StepProgress | null,
  fr: FirstRunProgress | null,
  m: Record<string, unknown>
): string {
  switch (id) {
    case "visit":
      return countsLine(visitCounts(m, p));
    case "first_run":
      if (typeof fr?.checked === "number") return `${plural(fr.checked, "job", "jobs")} checked, ${fr.saved} worth a look.`;
      return `${plural(c.main, "job", "jobs")} found, ${c.second} scored against your resume.`;
    case "scrape_jobs": {
      const siteCount = p?.sites?.length ?? (Array.isArray(m.sources) ? m.sources.length : 0);
      if (c.main === 0 && p?.sites?.length && p.sites.every((s) => s.state === "skipped" && s.error?.startsWith("Today's limit"))) {
        return "You've reached today's search limit. Shortlisted looks again tomorrow.";
      }
      if (c.main === 0) return "No new jobs this time.";
      return `${plural(c.main, "new job", "new jobs")}${siteCount > 1 ? ` from ${siteCount} sites` : ""}.`;
    }
    case "score_jobs":
      if (m.daily_limit_reached) return "Today's scoring limit was already reached. The rest are scored tomorrow.";
      if (c.main === 0 && c.failed === 0) return "No new jobs needed scoring.";
      return `${plural(c.main, "job", "jobs")} scored against your resume.`;
    case "customize_resumes":
      if (c.main === 0 && c.failed === 0) return "No jobs needed a tailored resume.";
      return `${plural(c.main, "tailored resume", "tailored resumes")} ready.`;
    case "job_manager":
      if (c.main === 0) return "No older jobs needed checking.";
      return `${plural(c.main, "older job", "older jobs")} checked${c.second ? `, ${c.second} closed` : ""}.`;
  }
}

function statsFor(
  id: RunWorkflowId,
  running: boolean,
  c: ReturnType<typeof finalCounts>,
  p: StepProgress | null,
  fr: FirstRunProgress | null,
  m: Record<string, unknown>
): RunStat[] {
  const of = (done: number, total: number) => (running && total > 0 ? `${done} of ${total}` : String(done));
  switch (id) {
    case "visit": {
      const { found, checked, good, maybe } = visitCounts(m, p);
      return [
        { label: "New jobs", value: String(found) },
        { label: "Checked", value: String(checked) },
        { label: "Good", value: String(good) },
        { label: "Maybe", value: String(maybe) },
      ];
    }
    case "first_run":
      if (typeof fr?.checked === "number") {
        return [
          { label: "Checked", value: String(fr.checked) },
          { label: "Worth a look", value: String(fr.saved) },
        ];
      }
      return [
        { label: "Jobs found", value: String(c.main) },
        { label: "Scored", value: String(c.second) },
      ];
    case "scrape_jobs": {
      const sites = p?.sites ?? [];
      return sites.length
        ? [
            { label: "Jobs found", value: String(c.main) },
            { label: "Sites done", value: `${sitesDone(sites)} of ${sites.length}` },
          ]
        : [{ label: "Jobs found", value: String(c.main) }];
    }
    case "score_jobs":
      return [
        { label: "Scored", value: running ? of(p?.done ?? 0, p?.total ?? 0) : String(c.main) },
        ...(c.failed ? [{ label: "Couldn't score", value: String(c.failed) }] : []),
      ];
    case "customize_resumes":
      return [
        { label: "Resumes", value: running ? of(p?.done ?? 0, p?.total ?? 0) : String(c.main) },
        ...(c.failed ? [{ label: "Couldn't write", value: String(c.failed) }] : []),
      ];
    case "job_manager":
      return [
        { label: "Checked", value: running ? of(p?.done ?? 0, p?.total ?? 0) : String(c.main) },
        { label: "Closed", value: String(c.second) },
      ];
  }
}

function percentFor(status: RunStatus, p: StepProgress | null, fr: FirstRunProgress | null, startedAt: number, now: number): number {
  if (status !== "running") return 100;
  // A visit isn't a list of equal parts, so its bar follows the time.
  if (!fr && p?.sites && p.etaAt) {
    const [gone, left] = [Math.max(0, now - startedAt), Math.max(0, Date.parse(p.etaAt) - now)];
    if (gone + left > 0) return Math.min(95, Math.round((gone / (gone + left)) * 100));
  }
  if (fr) {
    const t = fr.target || 10;
    if (typeof fr.checked === "number") return Math.round((Math.min(fr.checked, t) / t) * 100);
    return Math.round(((Math.min(fr.saved, t) + Math.min(fr.scored, t)) / (2 * t)) * 100);
  }
  if (p?.sites?.length) return Math.round((sitesDone(p.sites) / p.sites.length) * 100);
  return p && p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
}

function notesFor(
  run: RunReportInput,
  id: RunWorkflowId,
  c: ReturnType<typeof finalCounts>,
  sites: SiteProgress[],
  fr: FirstRunProgress | null,
  problems: string[]
): string[] {
  const notes: string[] = [...problems];
  for (const s of sites) {
    // A problem about the site says it already.
    if (s.rateLimits && !problems.some((problem) => problem.startsWith(s.label))) notes.push(`${s.label} slowed us down ${s.rateLimits === 1 ? "once" : `${s.rateLimits} times`}.`);
    if (s.state === "failed" && !(s.error && problems.includes(s.error))) notes.push(`${s.label}: ${s.error || "the search didn't work this time."}`);
  }
  if (c.failed > 0) {
    if (id === "visit") notes.push(`${plural(c.failed, "job", "jobs")} couldn't be read or checked. They get another try.`);
    if (id === "score_jobs" || id === "first_run") notes.push(`${plural(c.failed, "job", "jobs")} couldn't be scored.`);
    if (id === "customize_resumes") notes.push(`${plural(c.failed, "resume", "resumes")} couldn't be written.`);
    if (id === "job_manager") notes.push(`${plural(c.failed, "job", "jobs")} couldn't be checked.`);
  }
  if (fr?.scoringError) notes.push(fr.scoringError);
  const warnings = num(run.warning_count);
  if (run.status === "warning" && notes.length === 0 && warnings > 0) {
    notes.push(`Finished with ${plural(warnings, "warning", "warnings")}. See Technical details.`);
  }
  return notes;
}

/** Describes one run. Returns null for workflows the app doesn't know. */
export function buildRunReport(run: RunReportInput, now: number): RunReport | null {
  if (!isRunWorkflow(run.workflow_id)) return null;
  const id = run.workflow_id;
  const metrics = (run.metrics && typeof run.metrics === "object" ? run.metrics : {}) as Record<string, unknown>;
  const p = readStepProgress(metrics);
  const fr = id === "first_run" ? readFirstRunProgress(metrics) : null;
  const status = toStatus(run, now);
  const running = status === "running";
  const sites = fr?.sites ?? p?.sites ?? [];
  const counts = finalCounts(id, p, fr, metrics);
  const notes = status === "done" || status === "failed" ? notesFor(run, id, counts, sites, fr, id === "visit" ? visitCounts(metrics, p).problems : []) : [];
  const reason =
    status === "failed"
      ? friendlyRunError(runText(run))
      : status === "stopped"
      ? /terminated by user/.test(runText(run))
        ? "You stopped it. Everything found so far is saved."
        : "It stopped before it finished, for example because Shortlisted or the computer was closed."
      : null;
  const tone: RunTone = status === "done" && notes.length > 0 ? "notes" : status;

  const headline = running
    ? liveHeadline(id, p, fr)
    : status === "done"
    ? doneHeadline(id, counts, p, fr, metrics)
    : reason!;

  const completed = run.completed_at || null;
  const duration =
    typeof run.duration_seconds === "number"
      ? run.duration_seconds
      : completed
      ? Math.max(0, Math.round((Date.parse(completed) - Date.parse(run.started_at)) / 1000))
      : null;

  return {
    runId: run.id,
    workflowId: id,
    title: running ? RUN_LABELS[id].running : RUN_LABELS[id].done,
    status,
    tone,
    pill: PILL[tone],
    headline,
    stats: statsFor(id, running, counts, p, fr, metrics),
    percent: Math.max(0, Math.min(100, percentFor(status, p, fr, Date.parse(run.started_at), now))),
    sites,
    current: running ? p?.current ?? null : null,
    items: fr?.items ?? p?.items ?? [],
    itemsHeading: ITEMS_HEADING[id],
    etaAt: running ? p?.etaAt ?? fr?.etaAt ?? null : null,
    startedAt: run.started_at,
    finishedAt: running ? null : completed,
    durationSeconds: running ? null : duration,
    trigger: triggerLabel(run),
    notes,
    reason,
    legacy: !p && !fr,
    progress: p,
    firstRun: fr,
    searchFunnel: id === "scrape_jobs" || id === "first_run" ? readSearchFunnel(metrics.funnel) : null,
    spotCheck: id === "scrape_jobs" ? readSpotCheck(metrics.spot_check) : null,
  };
}

/** "45s", "4 min", "1 h 5 min". */
export function formatRunDuration(seconds: number | null | undefined): string | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return null;
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} h ${mins % 60} min`;
}
