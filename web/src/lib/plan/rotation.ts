import { enabledDirections, type SearchPlan } from "./types";
import { termDirections } from "./to-profile";

/** Searches per run on each site that takes one search word at a time. */
export const SEARCHES_PER_RUN = 8;
/** The furthest back a search looks, however long ago it last ran. */
export const MAX_LOOKBACK_DAYS = 7;
/** Main goals get this many searches for each "fine for now" one. */
const PRIORITY_WEIGHT = { main: 3, fine: 1 } as const;
/** Extra hours looked back, so jobs posted around the last run aren't missed. */
const LOOKBACK_MARGIN_HOURS = 6;
const HOUR_MS = 3_600_000;

/** When each search word (lowercase) last finished on a site. Words not in it have never run. */
export type TermRuns = Map<string, number>;

/**
 * This run's search words for one site. Every switched-on direction gets at least one and main
 * goals get most of the rest. A direction's first word runs every time; its other words take
 * turns, longest-waiting first. Main goals come first in the result.
 */
export function pickTerms(plan: SearchPlan, lastRuns: TermRuns, budget = SEARCHES_PER_RUN): string[] {
  const owner = termDirections(plan);
  const used = new Set<string>();
  const groups = enabledDirections(plan)
    .map((d) => ({
      weight: PRIORITY_WEIGHT[d.priority],
      terms: d.terms.filter((t) => {
        const key = t.toLowerCase();
        if (owner.get(key) !== d.id || used.has(key)) return false;
        used.add(key);
        return true;
      }),
      slots: 0,
    }))
    .filter((g) => g.terms.length > 0)
    .sort((a, b) => b.weight - a.weight); // stable: keeps the user's order within a priority

  let left = Math.max(0, budget);
  for (const g of groups) {
    if (left === 0) break;
    g.slots = 1;
    left--;
  }
  while (left > 0) {
    // The next search goes to whichever direction is furthest below its share.
    let next: (typeof groups)[number] | null = null;
    for (const g of groups) {
      if (g.slots === 0 || g.slots >= g.terms.length) continue;
      if (!next || g.weight / (g.slots + 1) > next.weight / (next.slots + 1)) next = g;
    }
    if (!next) break;
    next.slots++;
    left--;
  }

  const lastRun = (t: string) => lastRuns.get(t.toLowerCase()) ?? 0;
  const picks = groups.map((g) => {
    const [first, ...rest] = g.terms;
    const waiting = rest.map((t, i) => ({ t, i })).sort((a, b) => lastRun(a.t) - lastRun(b.t) || a.i - b.i);
    return { weight: g.weight, first, rest: waiting.slice(0, Math.max(0, g.slots - 1)).map((w) => w.t), slots: g.slots };
  });
  const ordered: string[] = [];
  for (const weight of [PRIORITY_WEIGHT.main, PRIORITY_WEIGHT.fine]) {
    const same = picks.filter((p) => p.weight === weight && p.slots > 0);
    ordered.push(...same.map((p) => p.first), ...same.flatMap((p) => p.rest));
  }
  return ordered;
}

/**
 * LinkedIn's posted-within filter ("r86400" = the last day) for a word that last ran at
 * `lastRunAt`: never shorter than the user's own setting, long enough to reach back to the last
 * run, and at most a week. A word that never ran looks back the full week.
 */
export function lookbackFor(base: string, lastRunAt: number | undefined, now: number): string {
  const match = /^r(\d+)$/.exec(base.trim());
  if (!match) return base; // "any time" or something unknown: leave the user's choice alone
  const baseSeconds = Number(match[1]);
  const maxSeconds = MAX_LOOKBACK_DAYS * 86_400;
  const since = lastRunAt ? Math.ceil((now - lastRunAt) / HOUR_MS + LOOKBACK_MARGIN_HOURS) * 3_600 : maxSeconds;
  // A gap of up to a day is covered by the usual daily window.
  const needed = since <= 86_400 + LOOKBACK_MARGIN_HOURS * 3_600 ? baseSeconds : Math.min(maxSeconds, since);
  return `r${Math.max(baseSeconds, needed)}`;
}

/**
 * The day's search words for one site that haven't run yet since `dayStart`. The day's choice stays
 * the same between visits: words that ran today keep their place in it, as if they still waited.
 */
export function wordsDueToday(plan: SearchPlan, lastRuns: TermRuns, dayStart: number, budget = SEARCHES_PER_RUN): { due: string[]; ran: number } {
  const ranToday = new Set([...lastRuns].filter(([, at]) => at >= dayStart).map(([word]) => word));
  const asAtMidnight = new Map([...lastRuns].map(([word, at]) => [word, at >= dayStart ? -1 : at] as const));
  const due = pickTerms(plan, asAtMidnight, budget).filter((word) => !ranToday.has(word.toLowerCase()));
  return { due: due.slice(0, Math.max(0, budget - ranToday.size)), ran: ranToday.size };
}
