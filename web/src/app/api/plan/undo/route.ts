import { NextResponse } from "next/server";
import { planErrorResponse, readBody } from "@/lib/plan/route-error";
import { restoreVersion } from "@/lib/plan/service";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

/** Brings back an earlier version of the plan. Body: { version } */
export async function POST(req: Request) {
  try {
    const { version } = await readBody(req);
    if (typeof version !== "number") return NextResponse.json({ error: "Choose a version." }, { status: 400 });
    return NextResponse.json(await restoreVersion(createSupabaseStaticClient(), version));
  } catch (err) {
    return planErrorResponse(err, "Couldn't bring back that version. Try again.");
  }
}
