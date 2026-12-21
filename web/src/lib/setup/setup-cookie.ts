/**
 * Cookie that remembers setup is finished. Named jobtrack_setup_complete before the rename to
 * Shortlisted (v3.4); the proxy swaps an old cookie for the new one on the next visit.
 * TODO(rename cleanup, after 2027-06-21): drop the legacy name.
 */
export const SETUP_COOKIE = "shortlisted_setup_complete";
export const LEGACY_SETUP_COOKIE = "jobtrack_setup_complete";

export const SETUP_COOKIE_OPTIONS = {
  path: "/",
  maxAge: 60 * 60 * 24 * 365, // 1 year
  sameSite: "lax" as const,
  httpOnly: false, // Accessible to client-side if needed
};

type CookieReader = { get(name: string): { value: string } | undefined };

/** True when the new or the pre-rename cookie says setup is finished. */
export function hasSetupCookie(cookies: CookieReader): boolean {
  return cookies.get(SETUP_COOKIE)?.value === "true" || cookies.get(LEGACY_SETUP_COOKIE)?.value === "true";
}
