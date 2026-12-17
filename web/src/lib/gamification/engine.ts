import {
  clampDailyApplyGoal,
  diffDateKeys,
  shiftDateKey,
} from "@/lib/daily-sprint";
import type {
  GameEvaluationResult,
  GameEvent,
  GameTransitionReward,
  HabitState,
} from "@/types";
import { GAMIFICATION_CONFIG } from "./config";

function toNonNegativeInt(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return Math.floor(value);
}

/**
 * Hydrates persisted app_settings.habit_state JSONB into a normalized HabitState
 * for todayKey, rolling over daily counters and migrating legacy freeze fields.
 */
export function normalizeGameState(raw: unknown, todayKey: string): HabitState {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Partial<HabitState>)
      : {};

  const sameTriageDay = obj.triage_date === todayKey;
  const sameLockedDay = obj.locked_date === todayKey;

  const currentStreak = toNonNegativeInt(obj.current_streak, 0);
  const longestStreak = Math.max(
    currentStreak,
    toNonNegativeInt(obj.longest_streak, 0),
  );

  // Backwards compatibility: hydrate `lives` from legacy `streak_freezes_left`
  const rawLives =
    typeof obj.lives === "number"
      ? obj.lives
      : typeof obj.streak_freezes_left === "number"
        ? obj.streak_freezes_left
        : GAMIFICATION_CONFIG.lives.defaultLives;

  const lives = Math.max(
    0,
    Math.min(GAMIFICATION_CONFIG.lives.maxLives, Math.floor(rawLives)),
  );

  return {
    current_streak: currentStreak,
    longest_streak: longestStreak,
    last_completed_date:
      typeof obj.last_completed_date === "string"
        ? obj.last_completed_date
        : null,
    lives,
    life_earned_date:
      obj.life_earned_date === todayKey ? todayKey : null,
    streak_freezes_left: lives,
    freeze_week_key:
      typeof obj.freeze_week_key === "string" ? obj.freeze_week_key : null,
    frozen_dates: Array.isArray(obj.frozen_dates)
      ? obj.frozen_dates
          .filter((d): d is string => typeof d === "string")
          .slice(-14)
      : [],
    triage_date: todayKey,
    triage_count_today: sameTriageDay
      ? toNonNegativeInt(obj.triage_count_today, 0)
      : 0,
    locked_date: todayKey,
    locked_count_today: sameLockedDay
      ? toNonNegativeInt(obj.locked_count_today, 0)
      : 0,
    lock_prompt_dismissed_date:
      obj.lock_prompt_dismissed_date === todayKey ? todayKey : null,
    goal_completed_date:
      obj.goal_completed_date === todayKey ? todayKey : null,
    xp: toNonNegativeInt(obj.xp, 0),
    total_applies: toNonNegativeInt(obj.total_applies, 0),
    total_reviews: toNonNegativeInt(obj.total_reviews, 0),
    badges: Array.isArray(obj.badges)
      ? obj.badges.filter((b): b is string => typeof b === "string")
      : [],
  };
}

/**
 * Reconciles missed days between last_completed_date and yesterdayKey.
 * Consumes 1 Life per missed day if enough Lives are available; otherwise resets streak.
 */
export function reconcileMissedDays(
  state: HabitState,
  todayKey: string,
): { state: HabitState; livesConsumed: number } {
  const next: HabitState = { ...state };
  if (
    !next.last_completed_date ||
    next.last_completed_date === todayKey ||
    next.current_streak <= 0
  ) {
    return { state: next, livesConsumed: 0 };
  }

  const yesterdayKey = shiftDateKey(todayKey, -1);
  const gapDays = diffDateKeys(next.last_completed_date, yesterdayKey);
  if (gapDays <= 0) {
    return { state: next, livesConsumed: 0 };
  }

  if (next.lives >= gapDays) {
    const protectedDates: string[] = [];
    for (let i = 1; i <= gapDays; i++) {
      protectedDates.push(shiftDateKey(next.last_completed_date, i));
    }
    next.lives -= gapDays;
    next.streak_freezes_left = next.lives;
    next.last_completed_date = yesterdayKey;
    next.frozen_dates = [...(next.frozen_dates ?? []), ...protectedDates].slice(-14);
    return { state: next, livesConsumed: gapDays };
  }

  next.current_streak = 0;
  return { state: next, livesConsumed: 0 };
}

/**
 * Pure state-machine reducer for all gamification events (sync, apply, triage, goal changes).
 */
export function reduceGameState(params: {
  rawState: unknown;
  appliedTodayCount: number;
  dailyGoal: number;
  todayKey: string;
  event: GameEvent;
}): GameEvaluationResult {
  const { rawState, appliedTodayCount, dailyGoal, todayKey, event } = params;
  const clampedGoal = clampDailyApplyGoal(dailyGoal);

  const normalized = normalizeGameState(rawState, todayKey);
  const reconciled = reconcileMissedDays(normalized, todayKey);
  const state = reconciled.state;

  const rewards: GameTransitionReward = {
    streakAdvanced: false,
    livesEarned: 0,
    livesConsumed: reconciled.livesConsumed,
    xpEarned: 0,
    dailyGoalJustCompleted: false,
    unlockedBadges: [],
  };

  if (event.type === "triage_reviewed") {
    const count = Math.max(1, Math.floor(event.count ?? 1));
    state.triage_count_today += count;
    state.total_reviews = (state.total_reviews ?? 0) + count;
    rewards.xpEarned += count * GAMIFICATION_CONFIG.xp.perTriageReview;

    if (event.locked) {
      state.locked_count_today = (state.locked_count_today ?? 0) + 1;
      rewards.xpEarned += GAMIFICATION_CONFIG.xp.perLockInBonus;
    }

    // 3+ triage reviews in a day earns +1 Life (once per day, up to maxLives)
    if (
      state.triage_count_today >= GAMIFICATION_CONFIG.lives.reviewsRequiredForLife &&
      state.life_earned_date !== todayKey &&
      state.lives < GAMIFICATION_CONFIG.lives.maxLives
    ) {
      state.lives += 1;
      state.streak_freezes_left = state.lives;
      state.life_earned_date = todayKey;
      rewards.livesEarned = 1;
    }
  } else if (event.type === "apply_submitted") {
    state.total_applies = (state.total_applies ?? 0) + 1;
    rewards.xpEarned += GAMIFICATION_CONFIG.xp.perApply;
  } else if (event.type === "dismiss_lock_prompt") {
    state.lock_prompt_dismissed_date = todayKey;
  }

  // At least 1 application submitted today advances the streak (once per local day)
  if (
    appliedTodayCount >= GAMIFICATION_CONFIG.streak.minAppliesToAdvance &&
    state.last_completed_date !== todayKey
  ) {
    state.current_streak += 1;
    state.longest_streak = Math.max(state.longest_streak, state.current_streak);
    state.last_completed_date = todayKey;
    rewards.streakAdvanced = true;
  }

  // Track full daily mission completion bonus XP (once per local day)
  if (
    appliedTodayCount >= clampedGoal &&
    state.goal_completed_date !== todayKey
  ) {
    state.goal_completed_date = todayKey;
    rewards.dailyGoalJustCompleted = true;
    rewards.xpEarned += GAMIFICATION_CONFIG.xp.perDailyGoalComplete;
  }

  state.xp = (state.xp ?? 0) + rewards.xpEarned;
  state.streak_freezes_left = state.lives;

  return { state, rewards };
}
