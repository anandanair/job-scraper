import { UPSTREAM_URL } from "@/lib/brand";
import { termDirections } from "@/lib/plan/to-profile";
import { enabledDirections, type SearchPlan } from "@/lib/plan/types";

/** Plain names for the job sites as the database knows them. */
const SOURCE_LABELS: Record<string, string> = {
  linkedin: "LinkedIn",
  careers_future: "CareersFuture",
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  remote_ok: "RemoteOK",
};

const sourceLabel = (source: string) => SOURCE_LABELS[source] ?? source;

/** How each search did over the last days, worked out from the queue. */
export interface SearchStat {
  source: string;
  sourceLabel: string;
  /** '' for company pages and RemoteOK's newest jobs, which aren't searched by word. */
  query: string;
  seen: number;
  /** Read and compared with the plan. */
  checked: number;
  good: number;
  /** good / checked, 0–100, or null before anything is checked. */
  goodRate: number | null;
}

export interface SearchPerformance {
  days: number;
  searches: SearchStat[];
  totals: { seen: number; checked: number; good: number };
}

export interface PerformanceRow {
  source: string;
  search_words: string[];
  status: string;
}

const CHECKED = new Set(["good", "maybe", "no"]);

/** A job that several searches showed counts for each of them, but once in the totals. */
export function searchPerformance(rows: PerformanceRow[], days: number): SearchPerformance {
  const bySearch = new Map<string, Omit<SearchStat, "goodRate">>();
  const totals = { seen: 0, checked: 0, good: 0 };
  for (const { source, search_words, status } of rows) {
    const searches = (search_words.length ? search_words : [""]).map((query) => {
      const key = `${source}\u0000${query}`;
      if (!bySearch.has(key)) bySearch.set(key, { source, sourceLabel: sourceLabel(source), query, seen: 0, checked: 0, good: 0 });
      return bySearch.get(key)!;
    });
    for (const count of [totals, ...searches]) {
      count.seen++;
      if (CHECKED.has(status)) count.checked++;
      if (status === "good") count.good++;
    }
  }
  const searches = [...bySearch.values()]
    .map((s) => ({ ...s, goodRate: s.checked > 0 ? Math.round((s.good / s.checked) * 100) : null }))
    .sort((a, b) => b.seen - a.seen);
  return { days, searches, totals };
}

export interface SearchGroup {
  /** The plan's direction these searches belong to; null for the rest. */
  name: string | null;
  searches: SearchStat[];
}

/**
 * Searches under the plan's directions, in the plan's order. RemoteOK is searched by the plan's
 * tags. Old search words and sites without any come last. No totals per direction: a job found by two searches counts in both rows.
 */
export function groupByDirection(searches: SearchStat[], plan: SearchPlan | null): SearchGroup[] {
  const owner = plan ? termDirections(plan) : new Map<string, string>();
  const tags = new Map((plan ? enabledDirections(plan) : []).flatMap((d) => d.remoteTags.map((tag) => [tag.toLowerCase(), d.id] as const)));
  const ownerOf = (s: SearchStat) => (s.source === "remote_ok" ? tags : owner).get(s.query.toLowerCase());
  const of = (id: string | undefined) => searches.filter((s) => ownerOf(s) === id);
  return [...(plan?.directions ?? []).map((d) => ({ name: d.name as string | null, searches: of(d.id) })), { name: null, searches: of(undefined) }].filter(
    (g) => g.searches.length > 0
  );
}

/** A search worth a look: enough checked jobs and not one good match. */
export const isWeakSearch = (s: SearchStat) => s.checked >= 5 && s.good === 0;

/**
 * An anonymous summary to share: sites, counts and rates only. Search terms are replaced by
 * numbers; no job titles, companies or resume details.
 */
export function buildShareText(perf: SearchPerformance, appVersion?: string): string {
  const pct = (r: number | null) => (r === null ? "–" : `${r}%`);
  const lines = [
    `Shortlisted search stats (last ${perf.days} days${appVersion ? `, v${appVersion}` : ""})`,
    "",
    `Jobs seen: ${perf.totals.seen} · checked: ${perf.totals.checked} · good matches: ${perf.totals.good}`,
    "",
    "| Search | Site | Seen | Checked | Good | Good rate |",
    "|---|---|---|---|---|---|",
  ];
  perf.searches.forEach((s, i) => {
    const name = s.query ? `Search ${i + 1}` : "No search term";
    lines.push(`| ${name} | ${s.sourceLabel} | ${s.seen} | ${s.checked} | ${s.good} | ${pct(s.goodRate)} |`);
  });
  return lines.join("\n");
}

/** A pre-filled GitHub issue on the upstream repo. GitHub caps URL length, so the body is trimmed. */
export function shareIssueUrl(text: string): string {
  const body = text.length > 6000 ? `${text.slice(0, 6000)}\n…` : text;
  const qs = new URLSearchParams({ title: "Search stats from my Shortlisted", body });
  return `${UPSTREAM_URL}/issues/new?${qs}`;
}
