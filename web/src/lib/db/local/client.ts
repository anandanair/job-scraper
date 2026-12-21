import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { runLocalSql } from "./hostClient";
import { createLocalFetch, type LocalFetch } from "./rest/localFetch";
import type { DbProfile } from "./profile";
import { appEnv } from "@/lib/env-compat";

/** Placeholder origin; requests never leave the process (see localFetch). */
export const LOCAL_SUPABASE_URL = "http://shortlisted.local";

const clients = new Map<DbProfile, SupabaseClient>();
const fetches = new Map<DbProfile, LocalFetch>();

/**
 * The fetch that answers supabase-js REST calls from a local database. It only reads the
 * URL's path and query, so a request built for any origin (even a Supabase URL) works.
 */
export function getLocalFetch(profile: DbProfile = "real"): LocalFetch {
  let localFetch = fetches.get(profile);
  if (!localFetch) {
    localFetch = createLocalFetch(async (sql) => (await runLocalSql(sql, profile)).rows, {
      debug: appEnv("DEBUG_LOCAL_SQL") === "1",
    });
    fetches.set(profile, localFetch);
  }
  return localFetch;
}

/**
 * The supabase-js client used in local mode. Same API as the Supabase client, so every
 * query in the app and the workers works unchanged.
 */
export function getLocalSupabaseClient(profile: DbProfile = "real"): SupabaseClient {
  let client = clients.get(profile);
  if (!client) {
    client = createClient(LOCAL_SUPABASE_URL, "local", {
      global: { fetch: getLocalFetch(profile) },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    clients.set(profile, client);
  }
  return client;
}

/** Forget cached schema details (after a restore or a demo reset). */
export function resetLocalSchemaCache(profile: DbProfile = "real"): void {
  fetches.get(profile)?.resetSchemaCache();
}
