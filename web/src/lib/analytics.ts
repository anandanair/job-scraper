import type { Job } from "@/types";
import { getLocalDateKey, shiftDateKey, diffDateKeys } from "@/lib/daily-sprint";
import { STEP_TYPE_META, isAppliedStatus, parseSteps } from "@/lib/applied-status";

/** Count of applications per local day (YYYY-MM-DD in the user's timezone). */
export function countAppliedByDay(jobs: Job[], timezone?: string | null): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const job of jobs) {
    if (!job.application_date) continue;
    const d = new Date(job.application_date);
    if (Number.isNaN(d.getTime())) continue;
    const key = getLocalDateKey(d, timezone);
    byDay.set(key, (byDay.get(key) ?? 0) + 1);
  }
  return byDay;
}

/** 0 = Monday … 6 = Sunday for a YYYY-MM-DD key. */
export function weekdayIndex(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Monday of the week that holds dateKey. */
export function startOfWeekKey(dateKey: string): string {
  return shiftDateKey(dateKey, -weekdayIndex(dateKey));
}

export interface HeatCell {
  date: string;
  count: number;
  /** 0 none, 1 some, 2 goal met, 3 double the goal. -1 = future day (not drawn). */
  level: -1 | 0 | 1 | 2 | 3;
}

export function heatLevel(count: number, goal: number): 0 | 1 | 2 | 3 {
  if (count <= 0) return 0;
  const g = Math.max(1, goal);
  if (count >= g * 2 && g > 0) return 3;
  if (count >= g) return 2;
  return 1;
}

/** Weeks (Monday first) ending with the current week; each week is 7 cells. */
export function buildHeatmap(
  byDay: Map<string, number>,
  todayKey: string,
  weeks: number,
  goal: number,
): HeatCell[][] {
  const firstMonday = shiftDateKey(startOfWeekKey(todayKey), -(weeks - 1) * 7);
  const grid: HeatCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = shiftDateKey(firstMonday, w * 7 + d);
      const future = diffDateKeys(todayKey, date) > 0;
      const count = byDay.get(date) ?? 0;
      col.push({ date, count, level: future ? -1 : heatLevel(count, goal) });
    }
    grid.push(col);
  }
  return grid;
}

export interface WeekSummary {
  /** Mon..Sun of the current week. */
  days: { date: string; count: number; future: boolean }[];
  thisWeek: number;
  lastWeek: number;
  /** Days this week (so far) where the goal was met. */
  goalDays: number;
}

export function summarizeWeek(
  byDay: Map<string, number>,
  todayKey: string,
  goal: number,
): WeekSummary {
  const monday = startOfWeekKey(todayKey);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDateKey(monday, i);
    return { date, count: byDay.get(date) ?? 0, future: diffDateKeys(todayKey, date) > 0 };
  });
  let lastWeek = 0;
  for (let i = 1; i <= 7; i++) lastWeek += byDay.get(shiftDateKey(monday, -i)) ?? 0;
  return {
    days,
    thisWeek: days.reduce((n, d) => n + d.count, 0),
    lastWeek,
    goalDays: days.filter((d) => !d.future && d.count >= Math.max(1, goal)).length,
  };
}

export interface ProgressFunnel {
  applied: number;
  heardBack: number;
  interviewed: number;
  finalRound: number;
  offer: number;
}

/**
 * How far applications got. "Heard back" = any reply (a step, an interview,
 * an offer or a rejection); later stages count anything that reached them.
 */
export function buildProgressFunnel(jobs: Job[]): ProgressFunnel {
  const out: ProgressFunnel = { applied: 0, heardBack: 0, interviewed: 0, finalRound: 0, offer: 0 };
  for (const job of jobs) {
    if (!isAppliedStatus(job.status)) continue;
    out.applied++;
    const steps = parseSteps(job.application_steps).filter((s) => s.type !== "follow_up");
    const maxRank = steps.reduce((r, s) => Math.max(r, STEP_TYPE_META[s.type].rank), 0);
    const hasInterview = steps.some((s) => STEP_TYPE_META[s.type].interview);
    const offer =
      job.status === "offer" || job.status === "accepted" || steps.some((s) => s.type === "offer_call");
    const interviewed = offer || job.status === "interviewing" || hasInterview;
    const heardBack = interviewed || job.status === "rejected" || steps.length > 0;
    if (heardBack) out.heardBack++;
    if (interviewed) out.interviewed++;
    if (offer || maxRank >= STEP_TYPE_META.final_round.rank) out.finalRound++;
    if (offer) out.offer++;
  }
  return out;
}

const MILESTONES = [1, 5, 10, 25, 50, 100, 150, 200, 300, 500, 750, 1000];

/** Next round-number application milestone above total. */
export function nextMilestone(total: number): { target: number; previous: number } {
  const target = MILESTONES.find((m) => m > total) ?? Math.ceil((total + 1) / 500) * 500;
  const previous = [...MILESTONES].reverse().find((m) => m <= total) ?? 0;
  return { target, previous };
}

/** Busiest weekday by total applications (null when there are none). */
export function bestWeekday(byDay: Map<string, number>): number | null {
  const totals = [0, 0, 0, 0, 0, 0, 0];
  for (const [date, count] of byDay) totals[weekdayIndex(date)] += count;
  const max = Math.max(...totals);
  return max > 0 ? totals.indexOf(max) : null;
}

export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
