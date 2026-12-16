import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { getJobById, updateJobById } from "@/lib/supabase/queries";
import { parseStatusHistory } from "@/lib/applied-status";
import { applyStepMutation, type StepMutation } from "@/lib/application-steps";
import type { Job } from "@/types";

export const dynamic = "force-dynamic";

/**
 * POST /api/jobs/[job_id]/steps
 * Body: { action: "add" | "update" | "delete", ... } (see StepMutation).
 * Steps are always rebuilt from the database row so concurrent edits are kept.
 */
export async function POST(request: Request, { params }: { params: Promise<{ job_id: string }> }) {
  try {
    const { job_id } = await params;
    const body = (await request.json().catch(() => null)) as StepMutation | null;
    if (!body || !["add", "update", "delete"].includes(body.action)) {
      return NextResponse.json({ error: "Invalid step request" }, { status: 400 });
    }

    const job = await getJobById(job_id);
    if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });

    let result;
    try {
      result = applyStepMutation(job, body);
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Invalid step" },
        { status: 400 }
      );
    }

    const updates: Partial<Job> = { ...result.updates };
    if (result.statusChange) {
      const history = parseStatusHistory(job.status_history);
      const last = history[history.length - 1];
      if (!last || last.to !== result.statusChange.to) {
        history.push({
          from: last ? last.to : job.status ?? null,
          to: result.statusChange.to,
          at: new Date().toISOString(),
          note: result.statusChange.note,
        });
      }
      updates.status_history = history;
    }

    const updated = await updateJobById(job_id, updates);
    if (!updated) return NextResponse.json({ error: "Update failed" }, { status: 404 });

    try {
      revalidateTag("dashboard-stats", "default");
    } catch {
      // Non-fatal
    }

    return NextResponse.json({ job: updated, statusChange: result.statusChange });
  } catch (error) {
    console.error("POST /api/jobs/[job_id]/steps error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    const missingColumn = /application_steps|column .* does not exist/i.test(message);
    return NextResponse.json(
      {
        error: missingColumn
          ? "Your database needs the latest update. Use the update banner at the top of the page."
          : "Failed to save step",
        details: message,
      },
      { status: missingColumn ? 409 : 500 }
    );
  }
}
