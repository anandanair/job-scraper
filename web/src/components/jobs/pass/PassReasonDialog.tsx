"use client";

import React, { useCallback, useState } from "react";
import { MessageCircleQuestion } from "lucide-react";
import { toast } from "sonner";
import { AppDialog, AppDialogBody, AppDialogHeader } from "@/components/ui/app-dialog";
import { PASS_REASONS, type PassReason } from "@/lib/sightings/codes";

export interface PassedJob {
  job_id: string;
  job_title?: string | null;
  company?: string | null;
}

/** Asks why the user passed on a job; one tap saves the reason (jobs.pass_reason). */
export function PassReasonDialog({ job, onClose }: { job: PassedJob | null; onClose: () => void }) {
  const [saving, setSaving] = useState<PassReason | null>(null);

  const save = async (reason: PassReason) => {
    if (!job) return;
    setSaving(reason);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(job.job_id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pass_reason: reason }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(res.status === 409 ? data?.error : undefined);
      }
      toast.success("Thanks, noted.");
      onClose();
    } catch (err) {
      // No connection throws a TypeError with a technical message.
      const message = err instanceof TypeError ? "" : (err as Error).message;
      toast.error(message || "Couldn't save that. Try again.");
    } finally {
      setSaving(null);
    }
  };

  const name = job?.job_title ? `"${job.job_title}"${job.company ? ` at ${job.company}` : ""}` : "this job";
  return (
    <AppDialog open={Boolean(job)} onOpenChange={(open) => !open && onClose()} size="sm" dismissible={!saving}>
      <AppDialogHeader
        icon={<MessageCircleQuestion className="size-4" />}
        tone="brand"
        title="Why not this one?"
        description={`Pick what was wrong with ${name}. It helps us see which searches miss.`}
      />
      <AppDialogBody>
        <div className="flex flex-wrap gap-2">
          {PASS_REASONS.map((r) => (
            <button
              key={r.id}
              type="button"
              disabled={Boolean(saving)}
              onClick={() => void save(r.id)}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                saving === r.id
                  ? "border-primary bg-primary-soft text-primary-soft-foreground"
                  : "border-border bg-card text-foreground-secondary hover:border-primary-border hover:bg-primary-soft/50"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </AppDialogBody>
    </AppDialog>
  );
}

/**
 * Pass toasts get a second button, "Tell us why", that opens the reason dialog. Render `dialog`
 * once in the component and pass `tellUsWhy(job)` as the toast's `cancel`.
 */
export function usePassReason() {
  const [job, setJob] = useState<PassedJob | null>(null);
  const tellUsWhy = useCallback(
    (passed: PassedJob) => ({ label: "Tell us why", onClick: () => setJob(passed) }),
    []
  );
  const dialog = <PassReasonDialog job={job} onClose={() => setJob(null)} />;
  return { tellUsWhy, dialog };
}
