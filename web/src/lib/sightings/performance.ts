import { UPSTREAM_URL } from "@/lib/brand";
import { termDirections } from "@/lib/plan/to-profile";
import type { SearchPlan } from "@/lib/plan/types";
import { sourceLabel } from "@/lib/activity/searchFunnel";

/**
 * Per-search results over the last N days (get_search_performance): what each search found, how
 * much of it scored as a good match, and what the spot checks rescued. Pure parsing + share text.
 */
export interface SearchStat {
  source: string;
  sourceLabel: string;
  /** '' for sources without a search term (company boards). */
  query: string;
  seen: number;
  saved: number;
  skipped: number;
  scored: number;
  good: number;
  great: number;
  passed: number;
  rescued: number;
  /** good / scored, 0–100, or null before anything is scored. */
  goodRate: number | null;
}

export interface SearchPerformance {
  days: number;
  searches: SearchStat[];
  totals: { listings: number; jobs: number; scored: number; good: number; great: number };
  checks: { checked: number; rescued: number; manualChecked: number; manualRescued: number };
}

const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const rate = (good: number, scored: number) => (scored > 0 ? Math.round((good / scored) * 100) : null);

export function readSearchPerformance(raw: unknown, days: number): SearchPerformance {
  const data = obj(raw);
  const searches = (Array.isArray(data.searches) ? data.searches : []).map((value) => {
    const s = obj(value);
    const source = String(s.source ?? "");
    const scored = num(s.scored);
    const good = num(s.good);
    return {
      source,
      sourceLabel: sourceLabel(source),
      query: String(s.query ?? ""),
      seen: num(s.seen),
      saved: num(s.saved),
      skipped: num(s.skipped),
      scored,
      good,
      great: num(s.great),
      passed: num(s.passed),
      rescued: num(s.rescued),
      goodRate: rate(good, scored),
    };
  });
  const t = obj(data.totals);
  const c = obj(data.checks);
  return {
    days,
    searches,
    totals: { listings: num(t.listings), jobs: num(t.jobs), scored: num(t.scored), good: num(t.good), great: num(t.great) },
    checks: {
      checked: num(c.checked),
      rescued: num(c.rescued),
      manualChecked: num(c.manual_checked),
      manualRescued: num(c.manual_rescued),
    },
  };
}

export interface SearchGroup {
  /** The plan's direction these searches belong to; null for the rest. */
  name: string | null;
  searches: SearchStat[];
}

/**
 * Searches under the plan's directions, in the plan's order. Old search words and sites without
 * any come last. No totals per direction: a job found by two searches counts in both rows.
 */
export function groupByDirection(searches: SearchStat[], plan: SearchPlan | null): SearchGroup[] {
  const owner = plan ? termDirections(plan) : new Map<string, string>();
  const of = (id: string | undefined) => searches.filter((s) => owner.get(s.query.toLowerCase()) === id);
  return [...(plan?.directions ?? []).map((d) => ({ name: d.name as string | null, searches: of(d.id) })), { name: null, searches: of(undefined) }].filter(
    (g) => g.searches.length > 0
  );
}

/** A search worth a look: enough scored jobs and not one good match. */
export const isWeakSearch = (s: SearchStat) => s.scored >= 5 && s.good === 0;

/**
 * An anonymous summary to share: sites, counts and rates only. Search terms are replaced by
 * numbers; no job titles, companies or resume details.
 */
export function buildShareText(perf: SearchPerformance, appVersion?: string): string {
  const pct = (r: number | null) => (r === null ? "–" : `${r}%`);
  const lines = [
    `Shortlisted search stats (last ${perf.days} days${appVersion ? `, v${appVersion}` : ""})`,
    "",
    `Listings seen: ${perf.totals.listings} · jobs scored: ${perf.totals.scored} · good matches (50+): ${perf.totals.good} · great (70+): ${perf.totals.great}`,
    `Spot checks: ${perf.checks.checked} skipped jobs scored, ${perf.checks.rescued} good · manual checks: ${perf.checks.manualChecked}, ${perf.checks.manualRescued} good`,
    "",
    "| Search | Site | Seen | Skipped | Scored | Good | Good rate |",
    "|---|---|---|---|---|---|---|",
  ];
  perf.searches.forEach((s, i) => {
    const name = s.query ? `Search ${i + 1}` : "No search term";
    lines.push(`| ${name} | ${s.sourceLabel} | ${s.seen} | ${s.skipped} | ${s.scored} | ${s.good} | ${pct(s.goodRate)} |`);
  });
  return lines.join("\n");
}

/** A pre-filled GitHub issue on the upstream repo. GitHub caps URL length, so the body is trimmed. */
export function shareIssueUrl(text: string): string {
  const body = text.length > 6000 ? `${text.slice(0, 6000)}\n…` : text;
  const qs = new URLSearchParams({ title: "Search stats from my Shortlisted", body });
  return `${UPSTREAM_URL}/issues/new?${qs}`;
}
