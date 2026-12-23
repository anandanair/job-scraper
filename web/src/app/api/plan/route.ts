import { NextResponse } from "next/server";
import { isDemoRequest } from "@/lib/demo/profile";
import { PLAN_COOKIE, PLAN_COOKIE_OPTIONS } from "@/lib/plan/plan-cookie";
import { planErrorResponse, readBody } from "@/lib/plan/route-error";
import { approvePlan, getPlanView, savePlanDraft } from "@/lib/plan/service";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

/** The search plan with its proposed changes and history. */
export async function GET() {
  try {
    return NextResponse.json(await getPlanView(createSupabaseStaticClient()));
  } catch (err) {
    return planErrorResponse(err, "Couldn't load your plan.");
  }
}

/**
 * Approves a plan, or saves the user's edits as a new version.
 * Body: { plan, version (the one being edited, null for a first plan), setup? }
 */
export async function POST(req: Request) {
  try {
    const { plan, version, setup } = await readBody(req);
    const saved = await approvePlan(createSupabaseStaticClient(), {
      plan,
      version: typeof version === "number" ? version : null,
      ...(setup === true ? { origin: "setup" as const } : {}),
    });
    const response = NextResponse.json(saved);
    // The cookie is about the user's own database, not the demo's.
    if (!(await isDemoRequest())) response.cookies.set(PLAN_COOKIE, "ready", PLAN_COOKIE_OPTIONS);
    return response;
  } catch (err) {
    return planErrorResponse(err, "Couldn't save your plan. Try again.");
  }
}

/** Keeps edits to a plan that isn't approved yet. Body: { plan } */
export async function PUT(req: Request) {
  try {
    const { plan } = await readBody(req);
    return NextResponse.json({ plan: await savePlanDraft(createSupabaseStaticClient(), plan) });
  } catch (err) {
    return planErrorResponse(err, "Couldn't save your changes. Try again.");
  }
}
