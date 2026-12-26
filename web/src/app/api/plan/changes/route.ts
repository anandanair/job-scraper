import { NextResponse } from "next/server";
import { callLLM } from "@/lib/llm/gateway";
import { changeAction } from "@/lib/plan/interview/service";
import { planErrorResponse, readBody } from "@/lib/plan/route-error";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

/**
 * One step of changing the approved plan. Body: { action, ... }
 * ask { text } · resume (look at a changed resume) · answer { revision, answer } ·
 * change { revision, turn, answer } · next (go on, or try again) · revise { text } · apply · discard
 */
export async function POST(req: Request) {
  try {
    const result = await changeAction(createSupabaseStaticClient(), await readBody(req), (options) => callLLM(options, 2));
    return NextResponse.json(result);
  } catch (err) {
    return planErrorResponse(err, "Couldn't change your plan. Try again.");
  }
}
