import { NextResponse } from "next/server";
import { callLLM } from "@/lib/llm/gateway";
import { interviewAction } from "@/lib/plan/interview/service";
import { planErrorResponse, readBody } from "@/lib/plan/route-error";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

/**
 * One step of the planning interview. Body: { action, revision, ... }. Every action but `start`,
 * `next` and `drop` names the revision it was made from.
 * start { basics, setup? } · answer { answer } · change { turn, answer } · finish { answer? } ·
 * correct { text } · more { topic? } · basics { basics } · next (go on, or try again) ·
 * create { dreamMode? } · simple (without AI) · drop
 */
export async function POST(req: Request) {
  try {
    const result = await interviewAction(createSupabaseStaticClient(), await readBody(req), (options) => callLLM(options, 2));
    return NextResponse.json(result);
  } catch (err) {
    return planErrorResponse(err, "Something went wrong. Your answers are saved. Try again.");
  }
}
