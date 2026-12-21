import { readEnvFiles } from "@/lib/env";

/**
 * Where the app keeps its data.
 * - "local": PGlite on this computer, served by the db-host process (see lib/db/local/).
 * - "supabase": a Supabase project (URL + service-role key in the env file).
 */
export type DbMode = "local" | "supabase";

export const DB_MODE_ENV_KEY = "SHORTLISTED_DB_MODE";
/** The pre-rename key; still read from older .env files (rewritten on startup). */
export const LEGACY_DB_MODE_ENV_KEY = "JOBTRACK_DB_MODE";

function readSetting(key: string): string {
  const fromProcess = process.env[key]?.trim();
  if (fromProcess) return fromProcess;
  try {
    return (readEnvFiles()[key] || "").trim();
  } catch {
    return "";
  }
}

function hasSupabaseCredentials(): boolean {
  const url = readSetting("NEXT_PUBLIC_SUPABASE_URL") || readSetting("SUPABASE_URL");
  const key = readSetting("SUPABASE_SERVICE_ROLE_KEY") || readSetting("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  return Boolean(url && key);
}

/** Pure resolution rule, exported for tests. */
export function resolveDbMode(explicit: string, hasSupabase: boolean): DbMode | null {
  const value = explicit.trim().toLowerCase();
  if (value === "local") return "local";
  if (value === "supabase") return "supabase";
  return hasSupabase ? "supabase" : null;
}

/**
 * The active mode, or null when setup has not chosen one yet.
 * An explicit SHORTLISTED_DB_MODE (or the pre-rename JOBTRACK_DB_MODE) wins; otherwise Supabase credentials mean Supabase
 * (every install from before local mode existed, and GitHub Actions).
 */
export function getDbMode(): DbMode | null {
  return resolveDbMode(
    readSetting(DB_MODE_ENV_KEY) || readSetting(LEGACY_DB_MODE_ENV_KEY),
    hasSupabaseCredentials()
  );
}

export function isLocalMode(): boolean {
  return getDbMode() === "local";
}

/** True when a database has been chosen and (for Supabase) credentials are present. */
export function isDatabaseConfigured(): boolean {
  const mode = getDbMode();
  if (mode === "local") return true;
  if (mode === "supabase") return hasSupabaseCredentials();
  return false;
}

/** Local mode needs a persistent disk and long-lived processes, which Vercel does not have. */
export function isLocalDbSupported(): boolean {
  return !process.env.VERCEL;
}
