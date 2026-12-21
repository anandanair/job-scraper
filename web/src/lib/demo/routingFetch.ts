import type { DbProfile } from "@/lib/db/local/profile";

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/**
 * A fetch for supabase-js that sends each request to the database of the current profile:
 * the demo workspace's local fetch in demo mode, else the client's usual fetch (the local
 * database or Supabase). The local fetch reads only the URL path, so requests built for a
 * Supabase URL are answered by the demo database unchanged.
 */
export function profileRoutingFetch(
  realFetch: FetchFn,
  deps: { resolveProfile: () => Promise<DbProfile>; demoFetch: () => FetchFn }
): FetchFn {
  return async (input, init) => {
    const profile = await deps.resolveProfile();
    return profile === "demo" ? deps.demoFetch()(input, init) : realFetch(input, init);
  };
}
