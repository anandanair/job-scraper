import { NextResponse } from "next/server";
import {
  createLibraryEntry,
  listLibrary,
  sanitizeLibraryPatch,
  updateJobQuestion,
} from "@/lib/screening/store";

export const dynamic = "force-dynamic";

/** GET /api/answer-library — every saved Q&A, newest first. */
export async function GET() {
  try {
    return NextResponse.json({ entries: await listLibrary() });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to load saved answers", details: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

/**
 * POST /api/answer-library — saves a Q&A for reuse.
 * Body: { question, notes?, answer, source_job_id?, source_company?, question_id? }.
 * With question_id + source_job_id the question card is linked to the new entry.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const patch = sanitizeLibraryPatch(body);
    if (!patch.question?.trim()) {
      return NextResponse.json({ error: "A question is required" }, { status: 400 });
    }
    if (!patch.answer?.trim() && !patch.notes?.trim()) {
      return NextResponse.json({ error: "Add an answer or your notes first" }, { status: 400 });
    }
    const jobId = typeof body.source_job_id === "string" ? body.source_job_id : null;
    const entry = await createLibraryEntry({
      ...patch,
      source_job_id: jobId,
      source_company: typeof body.source_company === "string" ? body.source_company.slice(0, 200) : null,
    });
    if (jobId && typeof body.question_id === "string") {
      await updateJobQuestion(jobId, body.question_id, { library_id: entry.id });
    }
    return NextResponse.json({ entry });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to save answer", details: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
