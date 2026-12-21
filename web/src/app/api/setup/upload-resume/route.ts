import { NextResponse } from "next/server";
import { parseResumePdfDetailed } from "@/lib/resumeParser";
import { upsertBaseResume } from "@/lib/supabase/queries";
import { summarizeResumeForSetup } from "@/lib/setup/searchSuggestions";
import { demoGuard } from "@/lib/demo/guard";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "Choose a PDF file first." }, { status: 400 });
    }
    if (file.type && file.type !== "application/pdf") {
      return NextResponse.json({ error: "That isn't a PDF. Save your resume as a PDF and try again." }, { status: 400 });
    }
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "That file is over 10 MB. Try a smaller PDF." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 1. Read the PDF word for word (AI only labels lines; contact details never leave this computer)
    const { resume: parsedResume, unplacedCount } = await parseResumePdfDetailed(buffer);

    // 2. Save structured resume directly to Supabase PostgreSQL table
    await upsertBaseResume(parsedResume);

    const parsedProfile = { ...summarizeResumeForSetup(parsedResume), unplacedCount };

    return NextResponse.json({
      success: true,
      parsed: true,
      profile: parsedProfile,
      message: "Resume parsed and baseline profile saved successfully.",
    });
  } catch (error: any) {
    console.error("Error processing resume:", error);
    return NextResponse.json(
      { error: error.message || "Failed to process resume." },
      { status: 500 }
    );
  }
}
