import type { HabitState } from "@/types";

/** Window event fired when today's apply progress or streak changes (e.g. after "Mark applied"). */
export const HABIT_CHANGED_EVENT = "shortlisted:habit-changed";

export interface HabitSnapshot {
  dailyApplyGoal: number;
  appliedTodayCount: number;
  habitState: Pick<HabitState, "current_streak" | "longest_streak" | "lives">;
}

/** Window event fired when the number of applications needing action changes. */
export const NEEDS_ACTION_EVENT = "shortlisted:needs-action";

export function emitNeedsAction(count: number) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<number>(NEEDS_ACTION_EVENT, { detail: count }));
}

export function emitHabitChanged(snapshot: HabitSnapshot) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<HabitSnapshot>(HABIT_CHANGED_EVENT, { detail: snapshot }));
}
