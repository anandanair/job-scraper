import { NextRequest, NextResponse } from "next/server";
import { buildPdfBuffer } from "@/lib/pdf";
import { buildResumePdfFilename } from "@/lib/daily-sprint";
import { getActiveResumeStyle, getUserProfileByEmail } from "@/lib/supabase/queries";

export const dynamic = "force-dynamic";

/** GET /api/base-resume/pdf — the base resume in the active style. `?download=true` saves it as a file. */
export async function GET(request: NextRequest) {
  try {
    const [resume, style] = await Promise.all([getUserProfileByEmail(), getActiveResumeStyle()]);
    if (!resume) return NextResponse.json({ error: "Add your resume first." }, { status: 404 });

    const pdf = await buildPdfBuffer(resume, style);
    const disposition = request.nextUrl.searchParams.get("download") === "true" ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${buildResumePdfFilename(resume.name, null, "Resume")}"`,
        "Cache-Control": "private, no-cache",
      },
    });
  } catch (error) {
    console.error("Error building the base resume PDF:", error);
    return NextResponse.json(
      { error: "Couldn't make the PDF", details: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
