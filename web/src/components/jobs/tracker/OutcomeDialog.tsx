"use client";

import { useState } from "react";
import { Flag, Loader2 } from "lucide-react";
import type { ApplicationOutcome, Job } from "@/types";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
} from "@/components/ui/app-dialog";
import {
  CLOSE_REASONS,
  STEP_TYPE_META,
  getReachedStep,
  getStatusMeta,
  type AppliedStatus,
} from "@/lib/applied-status";
import { sectionLabel } from "@/components/shared/surfaces";

/** Optional "why did it end?" details for a closed application. Everything is skippable. */
export default function OutcomeDialog({
  job,
  open,
  onOpenChange,
  onSave,
}: {
  job: Job | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (outcome: ApplicationOutcome) => Promise<void>;
}) {
  const [reasons, setReasons] = useState<string[]>(job?.application_outcome?.reasons ?? []);
  const [note, setNote] = useState(job?.application_outcome?.note ?? "");
  const [saving, setSaving] = useState(false);

  if (!job) return null;
  const status = job.status as AppliedStatus;
  const options = CLOSE_REASONS[status] ?? [];
  const reached = getReachedStep(job);

  const toggle = (r: string) =>
    setReasons((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));

  const save = async () => {
    setSaving(true);
    try {
      await onSave({
        ...job.application_outcome,
        reasons,
        note: note.trim() || null,
        reached_step: reached,
        closed_at: job.application_outcome?.closed_at ?? new Date().toISOString(),
      });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppDialog open={open} onOpenChange={onOpenChange} size="md" dismissible={!saving}>
      <AppDialogHeader
        icon={<Flag className="size-5" />}
        tone="neutral"
        title={`${getStatusMeta(job.status).label}: what happened?`}
        description={`${job.job_title} at ${job.company}`}
      />
      <AppDialogBody className="space-y-5">
        {reached && (
          <p className="rounded-xl bg-muted/60 px-3 py-2 text-sm text-foreground-secondary">
            You got as far as: <span className="font-semibold">{STEP_TYPE_META[reached].label}</span>
          </p>
        )}
        {options.length > 0 && (
          <section>
            <h4 className={`${sectionLabel} mb-2`}>Reason (optional)</h4>
            <div className="flex flex-wrap gap-1.5">
              {options.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => toggle(r)}
                  aria-pressed={reasons.includes(r)}
                  className={`h-8 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    reasons.includes(r)
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border/70 bg-card text-foreground-secondary hover:bg-surface-raised"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </section>
        )}
        <section>
          <h4 className={`${sectionLabel} mb-2`}>Note (optional)</h4>
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            placeholder="Anything worth remembering for next time"
            className="w-full resize-none rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
        </section>
      </AppDialogBody>
      <AppDialogFooter>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          disabled={saving}
          className="inline-flex h-9 items-center rounded-full border border-border/70 bg-card px-4 text-sm font-semibold text-foreground-secondary hover:bg-surface-raised cursor-pointer"
        >
          Skip
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
        >
          {saving && <Loader2 className="size-4 animate-spin" />}
          Save
        </button>
      </AppDialogFooter>
    </AppDialog>
  );
}
