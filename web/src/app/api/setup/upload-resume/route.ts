import { NextResponse } from "next/server";
import { parseResumePdfDetailed } from "@/lib/resumeParser";
import { getUserProfileByEmail, upsertBaseResume } from "@/lib/supabase/queries";
import { summarizeResumeForSetup } from "@/lib/setup/searchSuggestions";
import { MAX_RESUME_BYTES, keepTailoringPreferences } from "@/lib/setup/resumeUpload";
import { demoGuard } from "@/lib/demo/guard";

export const dynamic = "force-dynamic";

/** Reads a resume PDF. Saves nothing, so the user can review it first; PUT saves it. */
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
    if (file.size > MAX_RESUME_BYTES) {
      return NextResponse.json({ error: "That file is over 10 MB. Try a smaller PDF." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Read the PDF word for word (AI only labels lines; contact details never leave this computer)
    const { resume, unplacedCount } = await parseResumePdfDetailed(buffer);

    return NextResponse.json({
      success: true,
      resume,
      profile: { ...summarizeResumeForSetup(resume), unplacedCount },
    });
  } catch (error: any) {
    console.error("Error processing resume:", error);
    return NextResponse.json(
      { error: error.message || "Failed to process resume." },
      { status: 500 }
    );
  }
}

/** Saves a resume read by POST, replacing the saved one. Tailoring settings are kept. */
export async function PUT(req: Request) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    const body = await req.json().catch(() => null);
    const resume = body?.resume;
    if (!resume || typeof resume !== "object" || !Array.isArray(resume.experience)) {
      return NextResponse.json({ error: "There's no resume to save. Choose the PDF again." }, { status: 400 });
    }

    const current = await getUserProfileByEmail();
    const saved = await upsertBaseResume(keepTailoringPreferences(resume, current));

    return NextResponse.json({ success: true, resume: saved });
  } catch (error: any) {
    console.error("Error saving resume:", error);
    return NextResponse.json(
      { error: error.message || "Failed to save resume." },
      { status: 500 }
    );
  }
}
