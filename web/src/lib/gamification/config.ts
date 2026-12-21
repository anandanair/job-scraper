/**
 * Declarative rules and progression constants for Shortlisted's Gamification Engine.
 * Tune thresholds, life caps, and XP rewards here without touching UI or API routes.
 */
export const GAMIFICATION_CONFIG = {
  version: 1,
  streak: {
    /** Minimum applications submitted on a local day to advance the streak. */
    minAppliesToAdvance: 1,
  },
  lives: {
    /** Default starting lives for new or uninitialized profiles. */
    defaultLives: 1,
    /** Hard cap on banked lives to keep accountability real. */
    maxLives: 2,
    /** Triage reviews required in a single day to earn +1 Life. */
    reviewsRequiredForLife: 3,
  },
  xp: {
    perTriageReview: 5,
    perLockInBonus: 5,
    perApply: 50,
    perDailyGoalComplete: 100,
  },
} as const;
