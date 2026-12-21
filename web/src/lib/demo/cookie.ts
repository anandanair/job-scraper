/**
 * The cookie that puts one browser into demo mode. Not httpOnly: the banner and live updates
 * read it in the browser. Safe to expose: it only says "show sample data".
 * Shared by the server (lib/demo/profile.ts), the proxy and client components.
 */
export const DEMO_COOKIE = "shortlisted_demo";

export const DEMO_COOKIE_OPTIONS = {
  path: "/",
  maxAge: 60 * 60 * 24 * 365, // 1 year
  sameSite: "lax" as const,
  httpOnly: false,
};

export function isDemoCookieValue(value: string | null | undefined): boolean {
  return value === "1";
}

/** Browser only: whether this browser is in demo mode. */
export function readDemoCookieInBrowser(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .some((part) => {
      const [name, ...rest] = part.trim().split("=");
      return name === DEMO_COOKIE && isDemoCookieValue(rest.join("="));
    });
}
