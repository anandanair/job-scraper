import { createBrowserClient } from "@supabase/ssr";

declare global {
  interface Window {
    __SHORTLISTED_RUNTIME__?: {
      supabaseUrl?: string;
      supabaseAnonKey?: string;
      /** "local" when data lives in the local database (no Supabase Realtime). */
      dbMode?: "local" | "supabase" | null;
    };
  }
}

/**
 * Browser Supabase client (anon key only), used for Realtime subscriptions.
 * Reads runtime-injected config first (for CI-built prebuilt binaries where NEXT_PUBLIC_*
 * env vars were absent at build time), falling back to Next.js build-time env vars.
 * Throws when the anon key is not configured; callers catch this and disable live updates.
 */
export function createClient() {
  const runtime =
    typeof window !== "undefined" ? window.__SHORTLISTED_RUNTIME__ : undefined;
  const url =
    runtime?.supabaseUrl?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    runtime?.supabaseAnonKey?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "Supabase anon key is not configured; live updates are disabled."
    );
  }
  return createBrowserClient(url, anonKey);
}
