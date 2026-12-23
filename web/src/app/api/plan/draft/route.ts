import { NextResponse } from "next/server";
import { callLLM } from "@/lib/llm/gateway";
import { planErrorResponse, readBody } from "@/lib/plan/route-error";
import { draftPlanFor } from "@/lib/plan/service";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Drafts a plan from the user's words and resume. Body: { words, plan?, setup? } → { plan, source } */
export async function POST(req: Request) {
  try {
    const { words, plan, setup } = await readBody(req);
    const result = await draftPlanFor(
      createSupabaseStaticClient(),
      { words: typeof words === "string" ? words : "", plan, setup: setup === true },
      (options) => callLLM(options, 1)
    );
    return NextResponse.json(result);
  } catch (err) {
    return planErrorResponse(err, "Couldn't draft your plan. Try again.");
  }
}
