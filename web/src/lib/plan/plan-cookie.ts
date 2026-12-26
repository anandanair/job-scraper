/**
 * Remembers that this browser's database has an approved search plan, so the proxy doesn't look
 * it up on every page. Short-lived: a restored backup or another database gets checked again.
 */
export const PLAN_COOKIE = "shortlisted_plan_ready";

export const PLAN_COOKIE_OPTIONS = {
  path: "/",
  maxAge: 60 * 60 * 24, // 1 day
  sameSite: "lax" as const,
  httpOnly: true,
};

/** Pages that stay open while a plan waits for approval. */
const OPEN_PAGES = ["/plan", "/settings", "/setup", "/whats-new", "/error"];

export const isOpenWithoutPlan = (pathname: string): boolean =>
  OPEN_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/** A path inside this app to go on to, or "/" for anything else. */
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || /^\/[\\/]/.test(value) || /[\u0000-\u001f\\]/.test(value)) return "/";
  return value.startsWith("/api/") ? "/" : value;
}
