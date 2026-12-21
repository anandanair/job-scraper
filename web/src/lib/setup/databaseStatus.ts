import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnvCredentials } from "@/lib/env";
import { getDbMode, type DbMode } from "@/lib/db/mode";
import { getLocalSupabaseClient } from "@/lib/db/local/client";

/** Tables that must exist before setup step 1 counts as done. */
export const CORE_TABLES = ["jobs", "app_settings", "base_resume", "resume_style_settings"] as const;

export interface DatabaseStatus {
  mode: DbMode | null;
  /** All core tables exist and answer. */
  connected: boolean;
  missingTables: string[];
  /** Supabase mode only (the wizard needs them while setup is in progress). */
  supabaseUrl: string;
  serviceKey: string;
  /** A client for further setup checks, when a database is configured. */
  client: SupabaseClient | null;
}

/**
 * Shared by the setup page and /api/setup/status: which database is configured, and
 * whether its schema is in place. Works the same for local and Supabase mode.
 */
export async function getDatabaseStatus(): Promise<DatabaseStatus> {
  const mode = getDbMode();
  const empty: DatabaseStatus = {
    mode,
    connected: false,
    missingTables: [],
    supabaseUrl: "",
    serviceKey: "",
    client: null,
  };
  if (!mode) return empty;

  let client: SupabaseClient;
  let supabaseUrl = "";
  let serviceKey = "";
  if (mode === "local") {
    client = getLocalSupabaseClient();
  } else {
    ({ url: supabaseUrl, serviceKey } = getSupabaseEnvCredentials());
    if (!supabaseUrl || !serviceKey) return empty;
    client = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  }

  try {
    const results = await Promise.all(
      CORE_TABLES.map(async (table) => {
        const { error } = await client.from(table).select("*").limit(1);
        return { table, ok: !error || error.code === "PGRST116" };
      })
    );
    const missingTables = results.filter((r) => !r.ok).map((r) => r.table);
    return { mode, connected: missingTables.length === 0, missingTables, supabaseUrl, serviceKey, client };
  } catch (err) {
    console.warn("Could not check the database during setup:", err);
    return { ...empty, supabaseUrl, serviceKey, client };
  }
}
