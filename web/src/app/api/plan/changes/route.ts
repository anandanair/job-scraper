import { NextResponse } from "next/server";
import { callLLM } from "@/lib/llm/gateway";
import { planErrorResponse, readBody } from "@/lib/plan/route-error";
import { proposeFor, resolveChanges } from "@/lib/plan/service";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Asks the AI for changes. Body: { request? }; without one it looks at what changed in the resume. */
export async function POST(req: Request) {
  try {
    const { request } = await readBody(req);
    const changes = await proposeFor(createSupabaseStaticClient(), typeof request === "string" ? request : "", (options) =>
      callLLM(options, 1)
    );
    return NextResponse.json({ changes });
  } catch (err) {
    return planErrorResponse(err, "Couldn't suggest changes. Try again.");
  }
}

/** Applies the accepted changes and drops the rest. Body: { accept: string[] } */
export async function PATCH(req: Request) {
  try {
    const { accept } = await readBody(req);
    if (!Array.isArray(accept)) return NextResponse.json({ error: "Choose which changes to accept." }, { status: 400 });
    return NextResponse.json(await resolveChanges(createSupabaseStaticClient(), accept.map(String)));
  } catch (err) {
    return planErrorResponse(err, "Couldn't change your plan. Try again.");
  }
}
