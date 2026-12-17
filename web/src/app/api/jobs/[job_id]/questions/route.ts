import { NextResponse } from "next/server";
import { createJobQuestion, listJobQuestions, sanitizeQuestionPatch } from "@/lib/screening/store";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ job_id: string }> };

/** GET /api/jobs/[job_id]/questions — the job's saved question cards, in order. */
export async function GET(_request: Request, { params }: Ctx) {
  try {
    const { job_id } = await params;
    const questions = await listJobQuestions(job_id);
    return NextResponse.json({ questions });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to load questions", details: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

/** POST /api/jobs/[job_id]/questions — adds a question card (all fields optional). */
export async function POST(request: Request, { params }: Ctx) {
  try {
    const { job_id } = await params;
    const body = await request.json().catch(() => ({}));
    const question = await createJobQuestion(job_id, sanitizeQuestionPatch(body));
    return NextResponse.json({ question });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message || "Failed to add question" }, { status: 500 });
  }
}
