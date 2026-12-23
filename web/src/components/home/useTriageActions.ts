"use client";

import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import type { HabitState, Job } from "@/types";
import { rankSprintJobs, SNOOZE_DEFAULT_DAYS } from "@/lib/daily-sprint";
import { GAMIFICATION_CONFIG } from "@/lib/gamification";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";

export interface UndoRecord {
  job: Job;
  type: "keep" | "pass" | "snooze";
  previousInterest: boolean | null;
  previousSnoozedUntil: string | null;
}

const UNDO_TOAST_ID = "daily-apply-undo";

export async function patchJob(jobId: string, body: Partial<Job>): Promise<void> {
  const res = await fetch(`/api/jobs/${jobId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Couldn't save that. Try again.");
}

const without = (jobs: Job[], job: Job) => jobs.filter((j) => j.job_id !== job.job_id);

/**
 * Sorting jobs: keep, pass, later and undo. Changes the lists right away and saves in the
 * background. Shared by Home's sorting deck and the phone's sorting screen.
 */
export function useTriageActions({
  setSprintJobs,
  setTriageJobs,
  setHabitState,
  undoWith = "toast",
  onNotSaved,
  tellUsWhy,
}: {
  setSprintJobs: Dispatch<SetStateAction<Job[]>>;
  setTriageJobs: Dispatch<SetStateAction<Job[]>>;
  setHabitState: Dispatch<SetStateAction<HabitState>>;
  /** "toast" offers Undo for pass and later in a toast; "button" keeps the last action of any kind for the page's own Undo. */
  undoWith?: "toast" | "button";
  /** A change couldn't be saved and the job is back in the lists. */
  onNotSaved?: (job: Job) => void;
  /** Adds a "Tell us why" button to the pass toast (from usePassReason). */
  tellUsWhy?: (job: Job) => { label: string; onClick: () => void };
}) {
  const { markJobMutated } = useRealtimeJobs();
  const [undoRecord, setUndoRecord] = useState<UndoRecord | null>(null);

  const recordProgress = useCallback(
    async (locked: boolean) => {
      try {
        const res = await fetch("/api/home/habit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "record_triage", count: 1, locked }),
        });
        const data = await res.json();
        if (res.ok && data.habitState) {
          setHabitState(data.habitState);
          if (data.rewards?.livesEarned > 0) {
            toast.success(`❤️ +1 Life earned for reviewing ${GAMIFICATION_CONFIG.lives.reviewsRequiredForLife} jobs today! (${data.habitState.lives}/${GAMIFICATION_CONFIG.lives.maxLives} Lives)`);
          }
        }
      } catch {
        // Non-fatal
      }
    },
    [setHabitState],
  );

  const clearUndo = useCallback(() => {
    setUndoRecord(null);
    toast.dismiss(UNDO_TOAST_ID);
  }, []);

  /** Puts a job back where it was before the action. */
  const putBack = useCallback(
    ({ job, previousInterest }: UndoRecord) => {
      setSprintJobs((prev) => rankSprintJobs([job, ...without(prev, job)]));
      if (previousInterest === null) setTriageJobs((prev) => [job, ...without(prev, job)]);
    },
    [setSprintJobs, setTriageJobs],
  );

  const undoJob = useCallback(
    async (record: UndoRecord) => {
      markJobMutated(record.job.job_id);
      clearUndo();
      putBack(record);
      try {
        await patchJob(record.job.job_id, {
          is_interested: record.previousInterest,
          snoozed_until: record.previousSnoozedUntil,
        });
      } catch {
        toast.error("Couldn't undo that. Check your connection and try again.");
      }
    },
    [markJobMutated, clearUndo, putBack],
  );

  /** Remember an action so it can be undone from the toast, the page's Undo button or the "Z" key. */
  const recordUndo = useCallback(
    (record: UndoRecord) => {
      setUndoRecord(record);
      if (undoWith === "button") return;
      const releaseRecord = () => setUndoRecord((current) => (current === record ? null : current));
      toast(
        record.type === "pass"
          ? `Passed on "${record.job.job_title}" at ${record.job.company}.`
          : `Snoozed "${record.job.job_title}" for ${SNOOZE_DEFAULT_DAYS} days.`,
        {
          id: UNDO_TOAST_ID,
          duration: 8000,
          action: { label: "Undo", onClick: () => void undoJob(record) },
          ...(record.type === "pass" && tellUsWhy ? { cancel: tellUsWhy(record.job) } : {}),
          onDismiss: releaseRecord,
          onAutoClose: releaseRecord,
        },
      );
    },
    [undoJob, undoWith, tellUsWhy],
  );

  /** Shared by pass and later: take the job off both lists, save, and count the review. */
  const remove = useCallback(
    async (job: Job, type: "pass" | "snooze", changes: Partial<Job>, fromTriage: boolean) => {
      markJobMutated(job.job_id);
      const record: UndoRecord = {
        job,
        type,
        previousInterest: job.is_interested ?? null,
        previousSnoozedUntil: job.snoozed_until ?? null,
      };
      recordUndo(record);
      setSprintJobs((prev) => without(prev, job));
      setTriageJobs((prev) => without(prev, job));
      try {
        await patchJob(job.job_id, changes);
        if (fromTriage) await recordProgress(false);
      } catch (err) {
        // Not saved (a phone that lost its signal, say): bring the job back instead of losing it.
        setUndoRecord((current) => (current === record ? null : current));
        toast.dismiss(UNDO_TOAST_ID);
        putBack(record);
        onNotSaved?.(job);
        toast.error(err instanceof Error ? err.message : "Couldn't save that. Try again.");
      }
    },
    [markJobMutated, recordUndo, setSprintJobs, setTriageJobs, recordProgress, putBack, onNotSaved],
  );

  const pass = useCallback(
    (job: Job, fromTriage = false) => remove(job, "pass", { is_interested: false }, fromTriage),
    [remove],
  );

  const later = useCallback(
    (job: Job, fromTriage = false) =>
      remove(
        job,
        "snooze",
        {
          snoozed_until: new Date(Date.now() + SNOOZE_DEFAULT_DAYS * 24 * 60 * 60 * 1000).toISOString(),
          last_surfaced_at: new Date().toISOString(),
        },
        fromTriage,
      ),
    [remove],
  );

  const keep = useCallback(
    async (job: Job) => {
      markJobMutated(job.job_id);
      // A leftover pass/later undo would now act on the wrong job.
      clearUndo();
      const record: UndoRecord = {
        job,
        type: "keep",
        previousInterest: job.is_interested ?? null,
        previousSnoozedUntil: job.snoozed_until ?? null,
      };
      if (undoWith === "button") recordUndo(record);
      setHabitState((prev) => ({
        ...prev,
        triage_count_today: prev.triage_count_today + 1,
        locked_count_today: (prev.locked_count_today ?? 0) + 1,
      }));
      setTriageJobs((prev) => without(prev, job));
      setSprintJobs((prev) => rankSprintJobs([{ ...job, is_interested: true }, ...without(prev, job)]));
      try {
        await patchJob(job.job_id, { is_interested: true });
        await recordProgress(true);
      } catch (err) {
        setUndoRecord((current) => (current === record ? null : current));
        putBack(record);
        onNotSaved?.(job);
        toast.error(err instanceof Error ? err.message : "Couldn't save that. Try again.");
      }
    },
    [markJobMutated, clearUndo, undoWith, recordUndo, setHabitState, setTriageJobs, setSprintJobs, recordProgress, putBack, onNotSaved],
  );

  const undo = useCallback(() => {
    if (undoRecord) void undoJob(undoRecord);
  }, [undoRecord, undoJob]);

  return { undoRecord, keep, pass, later, undo, clearUndo };
}
