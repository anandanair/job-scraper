/**
 * Which local database a process or request works with:
 * - "real": the user's own data (<metaDir>/db).
 * - "demo": the demo workspace with sample data (<metaDir>/demo/db), see lib/demo/.
 *
 * Kept free of Next.js imports: the db-host and workers load it too.
 */
export type DbProfile = "real" | "demo";

/** Set on a db-host process to choose which database it owns. */
export const DB_PROFILE_ENV_KEY = "SHORTLISTED_DB_PROFILE";

export function parseDbProfile(value: string | null | undefined): DbProfile {
  return value?.trim().toLowerCase() === "demo" ? "demo" : "real";
}

/** The profile this process was started for (only a demo db-host sets it). */
export function processDbProfile(): DbProfile {
  return parseDbProfile(process.env[DB_PROFILE_ENV_KEY]);
}
