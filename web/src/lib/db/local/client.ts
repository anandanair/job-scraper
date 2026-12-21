import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { runLocalSql } from "./hostClient";
import { createLocalFetch, type LocalFetch } from "./rest/localFetch";
import { appEnv } from "@/lib/env-compat";

/** Placeholder origin; requests never leave the process (see localFetch). */
export const LOCAL_SUPABASE_URL = "http://shortlisted.local";

let client: SupabaseClient | null = null;
let localFetch: LocalFetch | null = null;

/**
 * The supabase-js client used in local mode. Same API as the Supabase client, so every
 * query in the app and the workers works unchanged.
 */
export function getLocalSupabaseClient(): SupabaseClient {
  if (!client) {
    localFetch = createLocalFetch(async (sql) => (await runLocalSql(sql)).rows, {
      debug: appEnv("DEBUG_LOCAL_SQL") === "1",
    });
    client = createClient(LOCAL_SUPABASE_URL, "local", {
      global: { fetch: localFetch },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return client;
}

/** Forget cached schema details (after a restore). */
export function resetLocalSchemaCache(): void {
  localFetch?.resetSchemaCache();
}
