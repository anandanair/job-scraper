import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { PLAN_COOKIE, PLAN_COOKIE_OPTIONS, safeNextPath } from "@/lib/plan/plan-cookie";
import { preparePlanGate } from "@/lib/plan/service";
import { hasSetupCookie } from "@/lib/setup/setup-cookie";
import { getAppSettings } from "@/lib/supabase/queries";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

/** How long to leave a browser alone when the plan couldn't be checked. */
const RECHECK_SECONDS = 120;

/**
 * Where the proxy sends a browser it doesn't know has an approved plan: on to the page it wanted,
 * or to the plan to review. Not under /api, because a link from another app may lead here.
 */
export async function GET(req: NextRequest) {
  const next = safeNextPath(req.nextUrl.searchParams.get("next"));
  // Relative, so it works through the phone gateway too.
  const go = (path: string) => new NextResponse(null, { status: 307, headers: { Location: path, "Cache-Control": "no-store" } });

  let gate: Awaited<ReturnType<typeof preparePlanGate>> = "unknown";
  try {
    if (!hasSetupCookie(req.cookies)) {
      const settings = await getAppSettings();
      if (!settings?.setup_completed) return go("/setup");
    }
    gate = await preparePlanGate(createSupabaseStaticClient());
  } catch (err) {
    console.warn("[Plan] Could not check the search plan:", (err as Error)?.message || err);
  }
  if (gate === "review") return go("/plan");
  const response = go(next);
  response.cookies.set(PLAN_COOKIE, gate, gate === "ready" ? PLAN_COOKIE_OPTIONS : { ...PLAN_COOKIE_OPTIONS, maxAge: RECHECK_SECONDS });
  return response;
}
