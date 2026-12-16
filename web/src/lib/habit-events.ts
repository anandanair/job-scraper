import type { HabitState } from "@/types";

/** Window event fired when today's apply progress or streak changes (e.g. after "Mark applied"). */
export const HABIT_CHANGED_EVENT = "jobtrack:habit-changed";

export interface HabitSnapshot {
  dailyApplyGoal: number;
  appliedTodayCount: number;
  habitState: Pick<HabitState, "current_streak" | "longest_streak" | "lives">;
}

export function emitHabitChanged(snapshot: HabitSnapshot) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<HabitSnapshot>(HABIT_CHANGED_EVENT, { detail: snapshot }));
}
