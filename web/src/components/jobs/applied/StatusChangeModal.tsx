"use client";

import { useState } from "react";
import { CalendarClock, Bell, StickyNote, ChevronRight, ClipboardCheck } from "lucide-react";
import { Job } from "@/types";
import {
  APPLIED_STATUS_META,
  AppliedStatus,
  formatDateTimeForInput,
  getStatusMeta,
} from "@/lib/applied-status";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
} from "@/components/ui/app-dialog";

interface StatusChangeModalProps {
  job: Job;
  targetStatus: AppliedStatus;
  /** Pre-fill the interview/event fields from the job's current values */
  initialEventAt: string | null;
  initialEventLabel: string | null;
  initialFollowUpAt: string | null;
  onClose: () => void;
  onSubmit: (payload: {
    status: AppliedStatus;
    next_event_at: string | null;
    next_event_label: string | null;
    follow_up_at: string | null;
    note: string;
  }) => Promise<void>;
}

const QUICK_FOLLOW_UPS = [
  { label: "3 days", days: 3 },
  { label: "7 days", days: 7 },
  { label: "14 days", days: 14 },
];

export default function StatusChangeModal({
  job,
  targetStatus,
  initialEventAt,
  initialEventLabel,
  initialFollowUpAt,
  onClose,
  onSubmit,
}: StatusChangeModalProps) {
  const [status, setStatus] = useState<AppliedStatus>(targetStatus);
  const [eventAt, setEventAt] = useState(
    formatDateTimeForInput(initialEventAt)
  );
  const [eventLabel, setEventLabel] = useState(initialEventLabel || "");
  const [followUpAt, setFollowUpAt] = useState(
    formatDateTimeForInput(initialFollowUpAt)
  );
  const [note, setNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setQuickFollowUp = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    setFollowUpAt(formatDateTimeForInput(d.toISOString()));
  };

  const handleSubmit = async () => {
    setError(null);
    if (status === "interviewing" && eventAt && !eventLabel.trim()) {
      setError("Give the interview a label (e.g. Technical Interview).");
      return;
    }
    setIsSubmitting(true);
    try {
      await onSubmit({
        status,
        next_event_at: eventAt ? new Date(eventAt).toISOString() : null,
        next_event_label: eventAt ? eventLabel.trim() || "Interview" : null,
        follow_up_at: followUpAt ? new Date(followUpAt).toISOString() : null,
        note: note.trim(),
      });
    } catch {
      // The caller already surfaces API failures as a toast; keep the modal open for a retry.
      setIsSubmitting(false);
    }
  };

  const currentMeta = getStatusMeta(job.status);

  return (
    <AppDialog
      open={true}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      size="md"
      dismissible={!isSubmitting}
    >
      <AppDialogHeader
        icon={<ClipboardCheck className="size-4.5" />}
        tone="brand"
        title="Update application status"
        description={`${job.job_title} · ${job.company}`}
      />

      <AppDialogBody className="space-y-5">
        {/* Status picker */}
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">
            Status
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(APPLIED_STATUS_META) as AppliedStatus[]).map((key) => {
              const meta = APPLIED_STATUS_META[key];
              const isSelected = status === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatus(key)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-all cursor-pointer ${
                    isSelected
                      ? meta.pillActiveClass + " shadow-xs"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isSelected ? "bg-white" : meta.dotClass
                    }`}
                  />
                  {meta.label}
                  {job.status === key && (
                    <span
                      className={`ml-auto text-[10px] font-semibold uppercase tracking-wide ${
                        isSelected ? "text-white/80" : "text-slate-400"
                      }`}
                    >
                      Current
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-400">
            {APPLIED_STATUS_META[status].description}
          </p>
        </div>

        {/* Interview scheduling (contextual) */}
        {status === "interviewing" && (
          <div className="rounded-xl border border-violet-200/80 bg-violet-50/60 p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium text-violet-900">
              <CalendarClock className="h-4 w-4 text-violet-600" />
              Schedule interview
            </div>
            <div className="space-y-3">
              <input
                type="datetime-local"
                value={eventAt}
                onChange={(e) => setEventAt(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
              <input
                type="text"
                value={eventLabel}
                onChange={(e) => setEventLabel(e.target.value)}
                placeholder="e.g. Technical Interview Round 2"
                maxLength={120}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
          </div>
        )}

        {/* Follow-up reminder */}
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-amber-900">
            <Bell className="h-4 w-4 text-amber-600" />
            Follow-up reminder
            <span className="text-xs font-normal text-amber-700">
              (optional)
            </span>
          </div>
          <input
            type="datetime-local"
            value={followUpAt}
            onChange={(e) => setFollowUpAt(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {QUICK_FOLLOW_UPS.map((q) => (
              <button
                key={q.days}
                type="button"
                onClick={() => setQuickFollowUp(q.days)}
                className="rounded-full border border-amber-200 bg-white px-3 py-1 text-xs font-medium text-amber-700 transition-colors hover:bg-amber-100 cursor-pointer"
              >
                in {q.label}
              </button>
            ))}
            {followUpAt && (
              <button
                type="button"
                onClick={() => setFollowUpAt("")}
                className="rounded-full px-3 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Note */}
        <div>
          <label className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-700">
            <StickyNote className="h-4 w-4 text-slate-400" />
            Note
            <span className="text-xs font-normal text-slate-400">
              (added to the timeline)
            </span>
          </label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="e.g. Recruiter Sarah said decision expected next week"
            className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        {error && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        )}
      </AppDialogBody>

      <AppDialogFooter
        meta={
          <span className="hidden sm:inline">
            {currentMeta.label} → {APPLIED_STATUS_META[status].label}
          </span>
        }
      >
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          className="inline-flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isSubmitting}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
        >
          {isSubmitting ? "Saving..." : "Save"}
          {!isSubmitting && <ChevronRight className="h-4 w-4" />}
        </button>
      </AppDialogFooter>
    </AppDialog>
  );
}
