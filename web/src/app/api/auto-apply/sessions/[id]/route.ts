import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import {
  getApplicationSessionById,
  getJobByIdStatic,
  markJobAppliedFromSession,
  updateApplicationSession,
  upsertAnswerBankEntry,
} from "@/lib/supabase/queries";
import { fingerprintPrompt, inferCountryCode, isSensitiveQuestion } from "@/lib/auto-apply/classifier";
import { cleanupSessionDocuments } from "@/lib/auto-apply/pdf-materializer";
import { getApplyWorkerStatus, stopApplyWorker } from "@/lib/auto-apply/worker-manager";
import { NormalizedFormField } from "@/types";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getApplicationSessionById(id);
    if (!session) {
      return NextResponse.json({ error: "Application session not found" }, { status: 404 });
    }
    return NextResponse.json({
      session,
      workerStatus: getApplyWorkerStatus(id),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to load application session", details: err.message },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getApplicationSessionById(id);
    if (!session) {
      return NextResponse.json({ error: "Application session not found" }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");

    if (action === "approve_step_fill") {
      const incomingFields: NormalizedFormField[] = Array.isArray(body.field_drafts)
        ? body.field_drafts
        : session.field_drafts;

      const job = await getJobByIdStatic(session.job_id);
      const inferredCountry = inferCountryCode(job?.location || "");

      // Persist answers marked "Save to Answer Bank" by the user
      for (const f of incomingFields) {
        if (f.saveToAnswerBank && f.value && f.value.trim()) {
          await upsertAnswerBankEntry({
            question_fingerprint: fingerprintPrompt(f.label),
            prompt_text: f.label,
            country_code: inferredCountry,
            answer_value: f.value.trim(),
            answer_type:
              f.controlType === "select" || f.controlType === "combobox"
                ? "select"
                : f.controlType === "radio"
                  ? "radio"
                  : f.controlType === "checkbox"
                    ? "checkbox"
                    : f.controlType === "textarea"
                      ? "textarea"
                      : "text",
            is_sensitive: Boolean(f.isSensitive || isSensitiveQuestion(f.label)),
          }).catch((e) => console.warn("[AnswerBank] Failed saving entry:", e));
        }
      }

      const normalized = incomingFields.map((f) => ({
        ...f,
        userConfirmed: true,
      }));

      const updated = await updateApplicationSession(id, {
        field_drafts: normalized,
        state: "approved_to_fill",
        blocker_type: null,
        blocker_message: null,
      });
      return NextResponse.json({ session: updated });
    }

    if (action === "resume_after_blocker") {
      const updated = await updateApplicationSession(id, {
        state: "in_progress",
        blocker_type: null,
        blocker_message: null,
      });
      return NextResponse.json({ session: updated });
    }

    if (action === "confirm_submitted") {
      const updated = await updateApplicationSession(id, {
        state: "submitted",
        blocker_type: null,
        blocker_message: null,
        submission_evidence: {
          confirmedAt: new Date().toISOString(),
          confirmationText: "Confirmed by user in JobTrack Review Workspace",
          finalUrl: session.target_apply_url,
          method: "user_confirmed",
        },
        completed_at: new Date().toISOString(),
      });

      await markJobAppliedFromSession(
        session.job_id,
        `Applied via JobTrack Auto Apply (${session.ats_provider})`
      );
      stopApplyWorker(id);
      try {
        revalidateTag("dashboard-stats", "default");
      } catch {}
      return NextResponse.json({ session: updated });
    }

    if (action === "mark_not_submitted") {
      stopApplyWorker(id);
      const updated = await updateApplicationSession(id, {
        state: "failed",
        blocker_type: null,
        blocker_message: null,
        error_message: "User confirmed application was not submitted.",
        completed_at: new Date().toISOString(),
      });
      return NextResponse.json({ session: updated });
    }

    if (action === "cancel") {
      stopApplyWorker(id);
      cleanupSessionDocuments(id);
      const updated = await updateApplicationSession(id, {
        state: "cancelled",
        blocker_type: null,
        blocker_message: null,
        completed_at: new Date().toISOString(),
      });
      return NextResponse.json({ session: updated });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    console.error("PATCH /api/auto-apply/sessions/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update application session", details: err.message },
      { status: 500 }
    );
  }
}
