import {
  getAppSettings,
  getAppliedTodaySummary,
  updateAppSettings,
} from "@/lib/supabase/queries";
import { clampDailyApplyGoal } from "@/lib/daily-sprint";
import type { AppSettings, GameEvaluationResult, GameEvent, HabitState } from "@/types";
import { reduceGameState } from "./engine";

/**
 * Server-side persistence for app_settings.habit_state.
 *
 * Every change is a read-modify-write of one JSONB column, so concurrent requests
 * (quick triage swipes, an apply landing while the navbar syncs) would overwrite
 * each other. All writes go through one in-process queue; Shortlisted runs a single
 * server per install, so this serializes every habit update.
 */
let queue: Promise<unknown> = Promise.resolve();

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

/** Fields whose change must be saved even on a plain sync (streak, lives, day rollover). */
const PERSISTED_SYNC_FIELDS: (keyof HabitState)[] = [
  "current_streak",
  "longest_streak",
  "last_completed_date",
  "lives",
  "frozen_dates",
  "goal_completed_date",
  "xp",
];

function syncChanged(raw: unknown, next: HabitState): boolean {
  const prev = (raw && typeof raw === "object" ? raw : {}) as Partial<HabitState>;
  return PERSISTED_SYNC_FIELDS.some(
    (key) => JSON.stringify(prev[key] ?? null) !== JSON.stringify(next[key] ?? null),
  );
}

export interface HabitUpdateResult extends GameEvaluationResult {
  settings: AppSettings | null;
  dailyApplyGoal: number;
  appliedToday: Awaited<ReturnType<typeof getAppliedTodaySummary>>;
}

/**
 * Applies one game event to the stored habit state and saves it.
 * `sync` events are saved only when the streak, lives or day actually changed.
 * `extraSettings` are written in the same update (e.g. a new daily goal).
 */
export function applyHabitEvent(
  event: GameEvent,
  options: { dailyGoal?: number; extraSettings?: Partial<AppSettings> } = {},
): Promise<HabitUpdateResult> {
  return serialized(async () => {
    const settings = await getAppSettings();
    const appliedToday = await getAppliedTodaySummary(settings?.schedule_timezone);
    const dailyApplyGoal = clampDailyApplyGoal(
      options.dailyGoal ?? settings?.daily_apply_goal,
    );

    const result = reduceGameState({
      rawState: settings?.habit_state,
      appliedTodayCount: appliedToday.count,
      dailyGoal: dailyApplyGoal,
      todayKey: appliedToday.todayKey,
      event,
    });

    const mustSave =
      event.type !== "sync" ||
      Boolean(options.extraSettings) ||
      syncChanged(settings?.habit_state, result.state);

    if (mustSave) {
      await updateAppSettings({
        ...(options.extraSettings ?? {}),
        habit_state: result.state,
      });
    }

    return { ...result, settings, dailyApplyGoal, appliedToday };
  });
}
