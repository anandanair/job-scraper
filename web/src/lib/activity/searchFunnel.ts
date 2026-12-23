import { isSkipReason, SKIP_REASON_LABELS, type SkipReason } from "@/lib/sightings/codes";
import { SPOT_CHECK_SKIP_LABELS } from "@/lib/sightings/spot-check";

/**
 * The "How we searched" view of a scrape run, read from metrics.funnel (written by the
 * SightingRecorder). Pure, so the run report and tests share it.
 */

export interface FunnelReason {
  code: SkipReason;
  label: string;
  count: number;
  examples: string[];
}

export interface FunnelSource {
  source: string;
  label: string;
  seen: number;
  saved: number;
  known: number;
  skipped: number;
  remembered: number;
  reasons: FunnelReason[];
}

export interface SearchFunnelView {
  totals: { seen: number; saved: number; known: number; skipped: number; remembered: number };
  sources: FunnelSource[];
}

/** Plain names for the providers recorded on sightings and jobs. */
export const SOURCE_LABELS: Record<string, string> = {
  linkedin: "LinkedIn",
  careers_future: "CareersFuture",
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  remote_ok: "RemoteOK",
};

export const sourceLabel = (source: string) => SOURCE_LABELS[source] ?? source;

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function readSearchFunnel(raw: unknown): SearchFunnelView | null {
  const funnel = obj(raw);
  const sourcesRaw = obj(funnel.sources);
  if (Object.keys(sourcesRaw).length === 0) return null;

  const sources: FunnelSource[] = Object.entries(sourcesRaw).map(([source, value]) => {
    const s = obj(value);
    const reasons: FunnelReason[] = Object.entries(obj(s.reasons))
      .filter(([code]) => isSkipReason(code))
      .map(([code, r]) => {
        const reason = obj(r);
        return {
          code: code as SkipReason,
          label: SKIP_REASON_LABELS[code as SkipReason],
          count: num(reason.count),
          examples: Array.isArray(reason.examples) ? reason.examples.filter((e): e is string => typeof e === "string") : [],
        };
      })
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);
    return {
      source,
      label: sourceLabel(source),
      seen: num(s.seen),
      saved: num(s.saved),
      known: num(s.known),
      skipped: num(s.skipped),
      remembered: num(s.remembered),
      reasons,
    };
  });
  sources.sort((a, b) => b.seen - a.seen);

  const t = obj(funnel.totals);
  return {
    totals: { seen: num(t.seen), saved: num(t.saved), known: num(t.known), skipped: num(t.skipped), remembered: num(t.remembered) },
    sources,
  };
}

/** Scored and good-match counts per source for one run (get_run_funnel). */
export interface RunFunnelScores {
  source: string;
  scored: number;
  good: number;
  great: number;
  checked: number;
  rescued: number;
}

export function readRunFunnelScores(raw: unknown): RunFunnelScores[] {
  const list = obj(raw).sources;
  if (!Array.isArray(list)) return [];
  return list.map((value) => {
    const s = obj(value);
    return {
      source: String(s.source ?? ""),
      scored: num(s.scored),
      good: num(s.good),
      great: num(s.great),
      checked: num(s.checked),
      rescued: num(s.rescued),
    };
  });
}

/** The run's spot check of skipped jobs (metrics.spot_check). */
export interface SpotCheckView {
  checked: number;
  rescued: number;
  unreadable: number;
  rescuedJobs: { jobId: string; title: string; company: string; score: number; reason: string | null }[];
  /** Why it didn't run, in plain words (null when it ran). */
  skipped: string | null;
}

export function readSpotCheck(raw: unknown): SpotCheckView | null {
  const s = obj(raw);
  if (typeof s.skipped === "string" && s.skipped) {
    // A dry run is expected; every other reason is worth a line in the report.
    if (s.skipped === "dry_run") return null;
    return { checked: 0, rescued: 0, unreadable: 0, rescuedJobs: [], skipped: SPOT_CHECK_SKIP_LABELS[s.skipped] ?? s.skipped };
  }
  if (num(s.checked) === 0 && num(s.unreadable) === 0) return null;
  const jobs = Array.isArray(s.rescued_jobs) ? s.rescued_jobs.map(obj) : [];
  return {
    checked: num(s.checked),
    rescued: num(s.rescued),
    unreadable: num(s.unreadable),
    rescuedJobs: jobs
      .filter((j) => typeof j.job_id === "string")
      .map((j) => ({
        jobId: String(j.job_id),
        title: String(j.title ?? "Untitled job"),
        company: String(j.company ?? ""),
        score: num(j.score),
        reason: isSkipReason(j.reason) ? SKIP_REASON_LABELS[j.reason] : null,
      })),
    skipped: null,
  };
}
