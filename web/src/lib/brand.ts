/**
 * The app's name and the identifiers derived from it, in one place.
 *
 * The app was called JobTrack (repo `job-scraper`) until v3.4. The LEGACY_* values keep
 * installs from before the rename working: their data folders, env keys, scheduled tasks,
 * GitHub forks and Supabase projects still use the old names. Mirrored in desktop/src/brand.ts
 * and inline at the top of scripts/*.mjs (those stay self-contained: the updater runs from a
 * temp copy). Keep them in sync.
 * TODO(rename cleanup, after 2027-06-21): drop the legacy fallbacks once old installs have updated.
 */
export const APP_NAME = "Shortlisted";
export const APP_TAGLINE = "Your AI job search agent";
export const APP_SLUG = "shortlisted";

export const LEGACY_APP_NAME = "JobTrack";
export const LEGACY_SLUG = "jobtrack";

export const UPSTREAM_OWNER = "anandanair";
export const UPSTREAM_REPO = "shortlisted";
/** Names the upstream repo (and so most users' forks) had before. */
export const LEGACY_REPO_NAMES = ["job-scraper", "linkedin-jobs-scrapper"] as const;
export const UPSTREAM_URL = `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}`;

/** True for the current upstream repo name or any name it had before (case-insensitive). */
export function isKnownRepoName(name: string | null | undefined): boolean {
  const n = String(name || "").toLowerCase();
  return n === UPSTREAM_REPO || (LEGACY_REPO_NAMES as readonly string[]).includes(n);
}

/** Name setup gives the Supabase project it creates; projects made before the rename are "jobtrack". */
export const SUPABASE_PROJECT_NAME = "shortlisted";
export const LEGACY_SUPABASE_PROJECT_NAME = "jobtrack";

export function isAppProjectName(name: string | null | undefined): boolean {
  const n = String(name || "").toLowerCase();
  return n === SUPABASE_PROJECT_NAME || n === LEGACY_SUPABASE_PROJECT_NAME;
}

/** Folder for logs, locks, the local database and updater state inside the data dir. */
export const META_DIR_NAME = ".shortlisted";
export const LEGACY_META_DIR_NAME = ".jobtrack";

/** Marker file at the root of a portable package. */
export const PORTABLE_MARKER = ".shortlisted-portable";
export const LEGACY_PORTABLE_MARKER = ".jobtrack-portable";

/** Marker in web/.next naming the version a local build was made from. */
export const BUILD_VERSION_MARKER = ".shortlisted-build-version";
export const LEGACY_BUILD_VERSION_MARKER = ".jobtrack-build-version";

/** Prefix of the environment variables the app reads (SHORTLISTED_DATA_DIR, ...). */
export const ENV_PREFIX = "SHORTLISTED_";
export const LEGACY_ENV_PREFIX = "JOBTRACK_";
