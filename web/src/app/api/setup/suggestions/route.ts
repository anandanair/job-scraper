import { NextResponse } from "next/server";
import { callLLM } from "@/lib/llm/gateway";
import { getUserProfileByEmail } from "@/lib/supabase/queries";
import { suggestSearchesFromResume } from "@/lib/setup/searchSuggestions";

export const dynamic = "force-dynamic";

/**
 * Setup step 4 pre-fill: job-title searches, location and a starter Dream Hunter profile
 * from the saved base resume. Falls back to resume rules if the AI call fails.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const intent = typeof body?.intent === "string" ? body.intent.slice(0, 600) : "";
    const resume = await getUserProfileByEmail();
    if (!resume) {
      return NextResponse.json({ error: "Add your resume first." }, { status: 404 });
    }
    const suggestions = await suggestSearchesFromResume(resume, (options) => callLLM(options, 1), intent);
    return NextResponse.json({ success: true, suggestions });
  } catch (err: any) {
    console.error("Error building search suggestions:", err);
    return NextResponse.json(
      { error: err?.message || "Could not suggest searches." },
      { status: 500 }
    );
  }
}
