import { AsyncLocalStorage } from "node:async_hooks";
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import type { DbProfile } from "@/lib/db/local/profile";
import { isLocalDbSupported } from "@/lib/db/mode";
import { DEMO_COOKIE, isDemoCookieValue } from "./cookie";

/**
 * Which database a server-side request reads and writes: the user's own ("real") or the
 * demo workspace ("demo"). Demo mode is per browser: the shortlisted_demo cookie decides.
 *
 * RULE: never resolve the profile inside a cache scope (unstable_cache, "use cache") or an
 * after() callback. Next.js forbids cookies() there, and this would quietly fall back to the
 * user's real data. Resolve it outside and run the cached work in runWithProfile(profile, ...),
 * with the profile as part of the cache key (see getCachedDashboardStats).
 */

const forcedProfile = new AsyncLocalStorage<DbProfile>();

/**
 * Runs fn (and everything it awaits) against the given database, whatever the cookie says.
 * The result is awaited inside the context, so a lazy supabase-js query returned by fn
 * (`() => client.from("jobs").select()`) also runs against that database.
 */
export function runWithProfile<T>(profile: DbProfile, fn: () => T | PromiseLike<T>): Promise<T> {
  return forcedProfile.run(profile, async () => await fn());
}

/** Demo mode needs the local database, which hosted (Vercel) deployments don't have. */
export function isDemoAvailable(): boolean {
  return isLocalDbSupported();
}

/**
 * The profile for the current call: a runWithProfile() override, else the request's demo
 * cookie, else "real" (outside a request: workers, startup hooks, background timers).
 */
export async function resolveDbProfile(): Promise<DbProfile> {
  if (!isDemoAvailable()) return "real";
  const forced = forcedProfile.getStore();
  if (forced) return forced;
  try {
    const store = await cookies();
    return isDemoCookieValue(store.get(DEMO_COOKIE)?.value) ? "demo" : "real";
  } catch (err) {
    // Let Next.js's own control-flow errors through (e.g. the bail-out to dynamic rendering).
    unstable_rethrow(err);
    return "real";
  }
}

export async function isDemoRequest(): Promise<boolean> {
  return (await resolveDbProfile()) === "demo";
}
