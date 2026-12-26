import type { PlanSourceId } from "@/lib/plan/types";

/**
 * Good matches wanted a day from each job site. A goal isn't a cap: after it, only the most promising
 * jobs are still opened. Kept with the other daily numbers in app_settings.max_jobs_per_search.
 */

/** Over all sites. More than anyone can apply to in a day. */
export const GOOD_JOBS_PER_DAY = 30;

export const goalKey = (site: PlanSourceId): string => `goal_${site}`;

export type Goals = Map<PlanSourceId, number>;

const sum = (goals: Goals) => [...goals.values()].reduce((n, goal) => n + goal, 0);

/** Lowers the highest goals until the total fits, for example after a site was switched on. */
function fit(goals: Goals): Goals {
  while (sum(goals) > GOOD_JOBS_PER_DAY) {
    const [site, goal] = [...goals].reduce((a, b) => (b[1] > a[1] ? b : a));
    if (goal <= 1) break;
    goals.set(site, goal - 1);
  }
  return goals;
}

/** The goal of each switched-on site: what the user chose, and an even share of the rest for the others. */
export function dailyGoals(sites: PlanSourceId[], saved?: Record<string, unknown> | null): Goals {
  const chosen = (site: PlanSourceId): number | null => {
    const goal = Math.floor(Number(saved?.[goalKey(site)]));
    return Number.isFinite(goal) && goal >= 1 ? Math.min(goal, GOOD_JOBS_PER_DAY) : null;
  };
  const open = sites.filter((site) => chosen(site) === null);
  const left = Math.max(0, GOOD_JOBS_PER_DAY - sites.reduce((n, site) => n + (chosen(site) ?? 0), 0));
  const share = (i: number) => Math.max(1, Math.floor(left / open.length) + (i < left % open.length ? 1 : 0));
  return fit(new Map(sites.map((site) => [site, chosen(site) ?? share(open.indexOf(site))])));
}

/** What is left to give out. */
export const goalsLeft = (goals: Goals): number => Math.max(0, GOOD_JOBS_PER_DAY - sum(goals));

/** One goal changed. It stops where the total is reached, and the others stay as the user left them. */
export function changeGoal(goals: Goals, site: PlanSourceId, goal: number): Goals {
  const most = (goals.get(site) ?? 0) + goalsLeft(goals);
  return new Map(goals).set(site, Math.min(most, Math.max(1, Math.round(goal))));
}
