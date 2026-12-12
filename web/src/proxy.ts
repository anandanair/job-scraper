import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { readEnvKeyFromDisk } from "@/lib/env";
import { checkApiRequest, parseAllowedHosts } from "@/lib/security/request-guard";

function isSupabaseConfigured(): boolean {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL) {
    return true;
  }
  return Boolean(readEnvKeyFromDisk("NEXT_PUBLIC_SUPABASE_URL") || readEnvKeyFromDisk("SUPABASE_URL"));
}

const ALLOWED_HOSTS = parseAllowedHosts(process.env.JOBTRACK_ALLOWED_HOSTS);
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
  if (isApi) {
    return NextResponse.next();
  }

  // 2. Allow internal Next.js assets and public files
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/public") ||
    pathname.includes(".") // static assets like favicon.ico, images, fonts
  ) {
    return NextResponse.next();
  }

  // 2. Check setup completion status:
  const hasSupabase = isSupabaseConfigured();

  // If Supabase is not configured at all, redirect to /setup
  if (!hasSupabase) {
    if (pathname === "/setup" || pathname.startsWith("/setup/")) {
      return NextResponse.next();
    }
    const setupUrl = request.nextUrl.clone();
    setupUrl.pathname = "/setup";
    const response = NextResponse.redirect(setupUrl);
    if (request.cookies.has("jobtrack_setup_complete")) {
      response.cookies.delete("jobtrack_setup_complete");
    }
    return response;
  }

  const isSetupComplete =
    request.cookies.get("jobtrack_setup_complete")?.value === "true";

  // If cookie confirms completion:
  if (isSetupComplete) {
    // Prevent navigating back to /setup (unless explicitly forced via ?force=true)
    if (pathname === "/setup" || pathname.startsWith("/setup/")) {
      if (!request.nextUrl.searchParams.has("force")) {
        const homeUrl = request.nextUrl.clone();
        homeUrl.pathname = "/";
        return NextResponse.redirect(homeUrl);
      }
    }
    return NextResponse.next();
  }

  // If cookie is not present yet, but Supabase IS configured:
  // Allow the request to pass to server components (which verify against app_settings in Supabase)
  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * Static chunks contain NEXT_PUBLIC_* values only (Supabase URL + anon key).
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
