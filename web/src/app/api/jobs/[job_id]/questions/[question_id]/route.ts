import { NextResponse } from "next/server";
import { deleteJobQuestion, sanitizeQuestionPatch, updateJobQuestion } from "@/lib/screening/store";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ job_id: string; question_id: string }> };

/** PATCH /api/jobs/[job_id]/questions/[question_id] — saves edits to a question card. */
export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { job_id, question_id } = await params;
    const body = await request.json().catch(() => ({}));
    const question = await updateJobQuestion(job_id, question_id, sanitizeQuestionPatch(body));
    if (!question) return NextResponse.json({ error: "Question not found" }, { status: 404 });
    return NextResponse.json({ question });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to save question", details: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

/** DELETE /api/jobs/[job_id]/questions/[question_id] */
export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    const { job_id, question_id } = await params;
    await deleteJobQuestion(job_id, question_id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to delete question", details: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
