import { createBrowserClient } from "@supabase/ssr";

/**
 * Browser Supabase client (anon key only), used for Realtime subscriptions.
 * Throws when the anon key is not configured; callers catch this and disable live updates.
 */
export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("Supabase anon key is not configured; live updates are disabled.");
  }
  return createBrowserClient(url, anonKey);
}
