import { ENV_PREFIX, LEGACY_ENV_PREFIX } from "./brand";

/** The app's own environment variables, without the SHORTLISTED_ / JOBTRACK_ prefix. */
export type AppEnvKey =
  | "DATA_DIR"
  | "RUNTIME_DIR"
  | "PACKAGED"
  | "DB_MODE"
  | "DB_HOST_IDLE_MS"
  | "DEBUG_LOCAL_SQL"
  | "ALLOWED_HOSTS"
  | "DESKTOP_CONTROL_URL"
  | "DESKTOP_TOKEN"
  | "BUILD_TARGET";

export function appEnvName(key: AppEnvKey): string {
  return `${ENV_PREFIX}${key}`;
}

export function legacyAppEnvName(key: AppEnvKey): string {
  return `${LEGACY_ENV_PREFIX}${key}`;
}

/**
 * Reads SHORTLISTED_<key>, falling back to the pre-rename JOBTRACK_<key>. Installs from
 * before v3.4 still set the old names: in their .env files, their scheduled task, and the
 * v3.3 updater that restarts the server after the update. Returns undefined when neither
 * is set to a non-blank value.
 */
export function appEnv(
  key: AppEnvKey,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | undefined {
  const current = env[appEnvName(key)];
  if (current !== undefined && current.trim() !== "") return current;
  const legacy = env[legacyAppEnvName(key)];
  if (legacy !== undefined && legacy.trim() !== "") return legacy;
  return undefined;
}
