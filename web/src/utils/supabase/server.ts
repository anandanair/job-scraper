import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { readEnvKeyFromDisk } from "@/lib/env";
import { migrateLegacyEnvIfNeeded } from "@/lib/paths";
import { getDbMode, isDatabaseConfigured } from "@/lib/db/mode";
import { getLocalSupabaseClient } from "@/lib/db/local/client";

let legacyMigrationChecked = false;

function getCredentials() {
  if (!legacyMigrationChecked) {
    legacyMigrationChecked = true;
    try {
      migrateLegacyEnvIfNeeded();
    } catch {
      // Non-fatal
    }
  }
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    readEnvKeyFromDisk("NEXT_PUBLIC_SUPABASE_URL") ||
    readEnvKeyFromDisk("SUPABASE_URL");

  // Server-only key. A NEXT_PUBLIC_ alias is deliberately NOT supported: NEXT_PUBLIC_ values are
  // inlined into the browser bundle.
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    readEnvKeyFromDisk("SUPABASE_SERVICE_ROLE_KEY");

  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    readEnvKeyFromDisk("NEXT_PUBLIC_SUPABASE_ANON_KEY");

  const effectiveKey = serviceKey || anonKey;

  // If unconfigured, provide a fallback placeholder so calls do not throw fatal sync "supabaseUrl is required"
  const isConfigured = Boolean(url && effectiveKey);
  const safeUrl = isConfigured ? url! : "https://unconfigured.supabase.co";
  const safeKey = isConfigured ? effectiveKey! : "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy.unconfigured";

  return {
    url: safeUrl,
    key: safeKey,
    isConfigured,
  };
}

export async function createSupabaseServerClient() {
  // Local mode: the same supabase-js API, answered by the local database (lib/db/local).
  if (getDbMode() === "local") return getLocalSupabaseClient() as ReturnType<typeof createServerClient>;
  const cookieStore = await cookies();
  const { url, key } = getCredentials();

  return createServerClient(
    url,
    key,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    }
  );
}

// Client for static / cached operations that do not require cookies or user session
export function createSupabaseStaticClient() {
  if (getDbMode() === "local") return getLocalSupabaseClient();
  const { url, key } = getCredentials();
  return createSupabaseClient(url, key);
}

/**
 * Returns whether a database is set up (local, or Supabase with credentials), without
 * creating a client. Used by startup hooks that must not touch an unconfigured database.
 */
export function isSupabaseConfigured(): boolean {
  if (getDbMode() === "local") return isDatabaseConfigured();
  return getCredentials().isConfigured;
}
