import { NextResponse } from "next/server";
import { callLLM } from "@/lib/llm/gateway";
import { preparePlan } from "@/lib/plan/prepare";
import { planErrorResponse, readBody } from "@/lib/plan/route-error";
import { PlanError } from "@/lib/plan/service";
import { syncPlan } from "@/lib/plan/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Makes the brief and the details agree again after an edit. Saves nothing.
 * Body: { before, plan } → { plan, clashes }
 */
export async function POST(req: Request) {
  try {
    const { before, plan } = await readBody(req);
    const result = await syncPlan(preparePlan(before), preparePlan(plan), (options) => callLLM(options, 2)).catch((err) => {
      console.warn("[Plan] Couldn't match the brief and the details:", (err as Error)?.message);
      throw new PlanError("The AI couldn't check your edits just now.", 502);
    });
    return NextResponse.json(result);
  } catch (err) {
    return planErrorResponse(err, "Couldn't check your edits. Try again.");
  }
}
