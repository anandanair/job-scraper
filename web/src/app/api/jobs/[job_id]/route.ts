import { NextResponse } from "next/server";
import { applyHabitEvent } from "@/lib/gamification/store";
import { revalidateTag } from "next/cache";
import {
  updateJobById,
  getJobById,
  getCustomizedResumeById,
  updateCustomizedResumeById,
  getActiveResumeStyle,
} from "@/lib/supabase/queries";
import { Job, StatusHistoryEntry } from "@/types";
import { parseStatusHistory } from "@/lib/applied-status";
import { resolveDbProfile } from "@/lib/demo/profile";
import { tailorSoon } from "@/lib/tailoring/soon";
import { createSupabaseStaticClient } from "@/utils/supabase/server";
import { applyPassReasonRules, DatabaseUpdateNeededError, saveWithPassReason } from "@/lib/jobs/pass-reason";

// Handler for PATCH requests to update a job
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ job_id: string }> }
) {
  try {
    const { job_id } = await params;
    if (!job_id) {
      return NextResponse.json(
        { error: "Job ID is required" },
        { status: 400 }
      );
    }

    const body = (await request.json()) as Partial<Job> & { note?: string };
    if (!body || Object.keys(body).length === 0) {
      return NextResponse.json(
        { error: "Update payload is required" },
        { status: 400 }
      );
    }

    // `note` is a transient field consumed by the history entry below;
    // the persisted column is `notes`.
    const { note, ...updates } = body;

    // Pass reasons are a fixed list; changing interest away from "passed" (e.g. Undo) clears it.
    const passReasonError = applyPassReasonRules(updates);
    if (passReasonError) return NextResponse.json({ error: passReasonError }, { status: 400 });

    // Append to the status history timeline whenever the status changes.
    // History is always rebuilt from the DB so concurrent updates are preserved.
    let previousApplicationDate: string | null | undefined;
    if (updates.status) {
      const currentJob = await getJobById(job_id);
      previousApplicationDate = currentJob?.application_date;
      const history = parseStatusHistory(currentJob?.status_history);
      const lastEntry = history[history.length - 1];
      const entryNote = note && note.trim() ? note.trim() : undefined;
      const newEntry: StatusHistoryEntry = {
        from: lastEntry ? lastEntry.to : currentJob?.status ?? null,
        to: updates.status,
        at: new Date().toISOString(),
        ...(entryNote ? { note: entryNote } : {}),
      };
      // Avoid duplicate consecutive entries for the same status
      if (!lastEntry || lastEntry.to !== newEntry.to) {
        history.push(newEntry);
      }
      updates.status_history = history;
    }

    // Stamp the applied date only the first time a job becomes applied. Moving an
    // application back to Applied (or undoing a close) keeps its real date, so it
    // doesn't count toward today's goal and streak again.
    if (updates.status === "applied" && !updates.application_date && !previousApplicationDate) {
      updates.application_date = new Date().toISOString();
    }

    const updatedJob = await saveWithPassReason(updates, (u) => updateJobById(job_id, u));

    if (!updatedJob) {
      return NextResponse.json(
        { error: `Job with ID ${job_id} not found or update failed` },
        { status: 404 }
      );
    }

    if (updates.is_interested === true && !updatedJob.customized_resume_id && (await resolveDbProfile()) !== "demo") {
      tailorSoon(createSupabaseStaticClient(), job_id);
    }

    // If job is being marked as applied, lock/snapshot the active theme configuration
    if (updates.status === "applied") {
      try {
        const currentJob = await getJobById(job_id);
        if (currentJob?.customized_resume_id) {
          const customResume = await getCustomizedResumeById(currentJob.customized_resume_id);
          if (customResume && !customResume.theme_config) {
            const activeStyle = await getActiveResumeStyle();
            if (activeStyle) {
              await updateCustomizedResumeById(currentJob.customized_resume_id, {
                theme_config: activeStyle,
              });
            }
          }
        }
      } catch (snapshotErr) {
        console.warn("Notice: Failed to snapshot theme_config on apply:", snapshotErr);
      }
    }

    // A first-time apply from anywhere (job page, tracker, import) advances today's
    // streak right away, not only when applied from the Home sprint.
    if (updates.status === "applied" && !previousApplicationDate) {
      try {
        await applyHabitEvent({ type: "sync" });
      } catch (habitErr) {
        console.warn("Notice: Failed to sync streak after apply:", habitErr);
      }
    }

    // Invalidate dashboard stats cache so UI counters refresh immediately
    try {
      revalidateTag("dashboard-stats", "default");
    } catch (e) {
      console.warn("Failed to revalidate dashboard-stats tag:", e);
    }

    return NextResponse.json(updatedJob, { status: 200 });
  } catch (error) {
    if (error instanceof DatabaseUpdateNeededError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("API Error updating job:", error);
    const errorMessage =
      error instanceof Error ? error.message : "An unknown error occurred";
    return NextResponse.json(
      { error: "Failed to update job", details: errorMessage },
      { status: 500 }
    );
  }
}
