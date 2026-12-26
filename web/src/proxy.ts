import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getDbMode, isLocalDbSupported } from "@/lib/db/mode";
import { DEMO_COOKIE, isDemoCookieValue } from "@/lib/demo/cookie";
import { checkApiRequest, parseAllowedHosts } from "@/lib/security/request-guard";
import { appEnv } from "@/lib/env-compat";
import {
  PHONE_DEVICE_HEADER,
  PHONE_GATEWAY_HEADER,
  verifyGatewayHeader,
} from "@/lib/phone-access/secret";
import {
  hasSetupCookie,
  LEGACY_SETUP_COOKIE,
  SETUP_COOKIE,
  SETUP_COOKIE_OPTIONS,
} from "@/lib/setup/setup-cookie";
import { isOpenWithoutPlan, PLAN_COOKIE } from "@/lib/plan/plan-cookie";

/** A database has been chosen: local, or Supabase (credentials present). */
function hasDatabase(): boolean {
  return getDbMode() !== null;
}

const ALLOWED_HOSTS = parseAllowedHosts(appEnv("ALLOWED_HOSTS"));
const IS_HOSTED = Boolean(process.env.VERCEL);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Every route: reject non-local Host headers (DNS rebinding). API routes additionally
  //    reject cross-site / cross-origin browser requests (CSRF). Pages still accept
  //    cross-site top-level navigation (e.g. following a link to localhost:3000).
  const isApi = pathname.startsWith("/api");
  const verdict = checkApiRequest({
    method: isApi ? request.method : "GET",
    host: request.headers.get("host"),
    origin: isApi ? request.headers.get("origin") : null,
    secFetchSite: isApi ? request.headers.get("sec-fetch-site") : null,
    allowedHosts: ALLOWED_HOSTS,
    isHosted: IS_HOSTED,
  });
  if (!verdict.ok) {
    return NextResponse.json({ error: verdict.reason }, { status: verdict.status });
  }

  // Strip spoofed Phone Gateway identity headers unless verified by this process's secret.
  const hasGatewayHeaders =
    request.headers.has(PHONE_GATEWAY_HEADER) || request.headers.has(PHONE_DEVICE_HEADER);
  const trustedGateway =
    hasGatewayHeaders && verifyGatewayHeader(request.headers.get(PHONE_GATEWAY_HEADER));
  const sanitizedNext = () => {
    if (hasGatewayHeaders && !trustedGateway) {
      const cleaned = new Headers(request.headers);
      cleaned.delete(PHONE_GATEWAY_HEADER);
      cleaned.delete(PHONE_DEVICE_HEADER);
      return NextResponse.next({ request: { headers: cleaned } });
    }
    return NextResponse.next();
  };

  if (isApi) {
    return sanitizedNext();
  }

  // 2. Allow internal Next.js assets and public files
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/public") ||
    pathname.includes(".") // static assets like favicon.ico, images, fonts
  ) {
    return sanitizedNext();
  }

  // A browser in demo mode sees the demo workspace, which is always set up: no setup
  // redirects, even before the user has chosen where to keep their own data.
  if (isLocalDbSupported() && isDemoCookieValue(request.cookies.get(DEMO_COOKIE)?.value)) {
    return sanitizedNext();
  }

  // 3. Check setup completion status:
  // If no database has been set up yet, redirect to /setup
  if (!hasDatabase()) {
    if (pathname === "/setup" || pathname.startsWith("/setup/")) {
      return sanitizedNext();
    }
    const setupUrl = request.nextUrl.clone();
    setupUrl.pathname = "/setup";
    const response = NextResponse.redirect(setupUrl);
    for (const name of [SETUP_COOKIE, LEGACY_SETUP_COOKIE]) {
      if (request.cookies.has(name)) response.cookies.delete(name);
    }
    return response;
  }

  // Until this browser is known to have an approved search plan, /plan/enter checks the database
  // and either lets it through or shows the plan to review.
  const readsPage = request.method === "GET" || request.method === "HEAD";
  if (readsPage && !request.cookies.has(PLAN_COOKIE) && !isOpenWithoutPlan(pathname)) {
    const enterUrl = request.nextUrl.clone();
    const wanted = new URLSearchParams(request.nextUrl.searchParams);
    wanted.delete("_rsc");
    enterUrl.pathname = "/plan/enter";
    enterUrl.search = "";
    enterUrl.searchParams.set("next", wanted.size ? `${pathname}?${wanted}` : pathname);
    return NextResponse.redirect(enterUrl);
  }

  const isSetupComplete = hasSetupCookie(request.cookies);
  // Installs from before the rename: swap the JobTrack-era cookie for the new one.
  const withCookieRename = (response: NextResponse) => {
    if (request.cookies.has(LEGACY_SETUP_COOKIE)) {
      if (isSetupComplete) response.cookies.set(SETUP_COOKIE, "true", SETUP_COOKIE_OPTIONS);
      response.cookies.delete(LEGACY_SETUP_COOKIE);
    }
    return response;
  };

  // If cookie confirms completion:
  if (isSetupComplete) {
    // Prevent navigating back to /setup (unless explicitly forced via ?force=true)
    if (pathname === "/setup" || pathname.startsWith("/setup/")) {
      if (!request.nextUrl.searchParams.has("force")) {
        const homeUrl = request.nextUrl.clone();
        homeUrl.pathname = "/";
        return withCookieRename(NextResponse.redirect(homeUrl));
      }
    }
    return withCookieRename(sanitizedNext());
  }

  // If cookie is not present yet, but a database IS configured:
  // Allow the request to pass to server components (which verify against app_settings)
  return sanitizedNext();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - api/data/restore (backup upload: the proxy would buffer the body and cut it at
     *   10 MB; the route applies the same request guard itself)
     * Static chunks contain NEXT_PUBLIC_* values only (Supabase URL + anon key).
     */
    "/((?!_next/static|_next/image|favicon.ico|api/data/restore).*)",
  ],
};
