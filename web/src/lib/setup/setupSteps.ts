/**
 * Setup wizard step rules, shared by the setup page, /api/setup/status and the wizard.
 *
 * Steps: 1 Database · 2 AI · 3 Resume · 4 What jobs to look for.
 * Older installs stored steps 5 and 6 (Resume Studio, Automation); those now map to 4.
 */
export type SetupStep = 1 | 2 | 3 | 4;

export const SETUP_STEP_COUNT = 4;

/** Daily numbers suggested in setup until the user picks their own. */
export { DEFAULT_DAILY_JOBS, DEFAULT_DAILY_RESUMES } from "@/lib/daily-limits";

/** Where the AI step goes on: the Google key first, until it is saved or skipped. */
export function aiScreen(
  hasAiKey: boolean,
  settings: { sorter_provider?: string | null; sorter_api_key_set?: boolean } | null | undefined
): "google" | "main" {
  return hasAiKey || settings?.sorter_api_key_set || settings?.sorter_provider ? "main" : "google";
}

/** Job-title searches allowed in setup and settings. */
export const MIN_SEARCH_QUERIES = 1;
export const MAX_SEARCH_QUERIES = 5;

/** Clamps any stored step number (including legacy 5/6) into the current 1–4 range. */
export function clampSetupStep(value: unknown): SetupStep {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return 1;
  if (n >= SETUP_STEP_COUNT) return SETUP_STEP_COUNT;
  return n as SetupStep;
}

interface SavedPreferencesLike {
  linkedin_search_queries?: unknown;
  linkedin_geo_id?: unknown;
  linkedin_location?: unknown;
}

/** True when at least one search and a location (preset Geo ID or a typed place) have been saved. */
export function hasSavedPreferences(settings: SavedPreferencesLike | null | undefined): boolean {
  if (!settings) return false;
  const queries = settings.linkedin_search_queries;
  return (
    Array.isArray(queries) &&
    queries.filter((q) => typeof q === "string" && q.trim()).length >= MIN_SEARCH_QUERIES &&
    Boolean(settings.linkedin_geo_id || (typeof settings.linkedin_location === "string" && settings.linkedin_location.trim()))
  );
}

/** The first step that still needs the user. Preferences live on the last step, so they never move it. */
export function resolvePendingSetupStep(state: {
  databaseReady: boolean;
  hasAiKey: boolean;
  hasResume: boolean;
}): SetupStep {
  if (!state.databaseReady) return 1;
  if (!state.hasAiKey) return 2;
  if (!state.hasResume) return 3;
  return 4;
}
