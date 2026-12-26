import { NextRequest, NextResponse } from "next/server";
import { LocalDataError, restoreLocalDatabase } from "@/lib/db/local/backup";
import { checkApiRequest, parseAllowedHosts } from "@/lib/security/request-guard";
import { appEnv } from "@/lib/env-compat";
import { demoGuard } from "@/lib/demo/guard";
import { PLAN_COOKIE } from "@/lib/plan/plan-cookie";

export const dynamic = "force-dynamic";

const ALLOWED_HOSTS = parseAllowedHosts(appEnv("ALLOWED_HOSTS"));

/**
 * Settings → Data / setup step 1 → "Restore from a backup". The body is the backup file.
 * This path is left out of proxy.ts (the proxy buffers bodies and cuts them at 10 MB), so
 * it applies the same request guard itself.
 */
export async function POST(req: NextRequest) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const verdict = checkApiRequest({
    method: req.method,
    host: req.headers.get("host"),
    origin: req.headers.get("origin"),
    secFetchSite: req.headers.get("sec-fetch-site"),
    allowedHosts: ALLOWED_HOSTS,
    isHosted: Boolean(process.env.VERCEL),
  });
  if (!verdict.ok) return NextResponse.json({ error: verdict.reason }, { status: verdict.status });
  if (!req.body) return NextResponse.json({ error: "Choose a backup file." }, { status: 400 });

  try {
    await restoreLocalDatabase(req.body);
    const response = NextResponse.json({ ok: true });
    // The backup may hold no approved search plan, so look again on the next page.
    response.cookies.delete(PLAN_COOKIE);
    return response;
  } catch (err) {
    const status = err instanceof LocalDataError ? err.status : 500;
    const message = err instanceof Error ? err.message : String(err);
    console.error("[data/restore]", message);
    return NextResponse.json({ error: message }, { status });
  }
}
