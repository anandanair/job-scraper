"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { ApplyProfileChips, Job, ScreeningVault } from "@/types";
import { ApplyKitPanel } from "@/components/home/ApplyKitPanel";
import PhoneHeader, { PhoneActionBar, phonePrimary, phoneSecondary, useGoBack } from "@/components/phone/PhoneHeader";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import {
  markJobApplied,
  recordApply,
  saveScreeningVault,
  undoJobApplied,
  type ApplyProgress,
} from "@/lib/apply/actions";
import { jobFormUrl } from "@/lib/apply/job-link";
import {
  clearApplyProgress,
  NO_PROGRESS,
  readApplyProgress,
  saveApplyProgress,
  subscribeApplyProgress,
} from "@/lib/apply/progress";
import { APPLIED_STATUSES, type AppliedStatus } from "@/lib/applied-status";
import { emitHabitChanged } from "@/lib/habit-events";
import { markHomeChanged } from "@/lib/home-refresh";
import { setGoneFromList, updateRememberedJob } from "@/lib/jobs-list-memory";
import ResumeCard from "./ResumeCard";

interface ApplyScreenProps {
  initialJob: Job;
  candidateProfile: ApplyProfileChips;
  initialVault: ScreeningVault;
  hasApiKey: boolean;
  hasBaseResume: boolean;
  nextJob: { id: string; title: string; company: string } | null;
}

/** What was just done on this screen, so it can be taken back. */
interface Finished {
  previousStatus: Job["status"];
  progress: ApplyProgress | null;
  copied: string[];
  useBaseResume: boolean;
}

const wasApplied = (job: Job) => APPLIED_STATUSES.includes(job.status as AppliedStatus);

/**
 * Phones: one screen to apply for a job. Get the resume, copy your details into the form, then say
 * it's done. Progress is kept on this phone, so switching to the form and back loses nothing.
 */
export default function ApplyScreen({
  initialJob,
  candidateProfile,
  initialVault,
  hasApiKey,
  hasBaseResume,
  nextJob,
}: ApplyScreenProps) {
  const [job, setJob] = useState(initialJob);
  const [vault, setVault] = useState(initialVault);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [saving, setSaving] = useState(false);
  const { markJobMutated } = useRealtimeJobs();
  const goBack = useGoBack("/");
  const progress = useSyncExternalStore(subscribeApplyProgress, readApplyProgress, () => NO_PROGRESS);
  const entry = progress.find((e) => e.jobId === job.job_id) ?? null;

  const applied = wasApplied(job);
  // Applied on the computer in the meantime: nothing left to continue here.
  useEffect(() => {
    if (applied) clearApplyProgress(job.job_id);
  }, [applied, job.job_id]);

  const resumeId = job.customized_resume_id;
  useEffect(() => {
    if (resumeId) updateRememberedJob(job.job_id, { customized_resume_id: resumeId });
  }, [resumeId, job.job_id]);

  const markApplied = async () => {
    setSaving(true);
    markJobMutated(job.job_id);
    try {
      const updated = await markJobApplied(job.job_id);
      markHomeChanged();
      setGoneFromList(job.job_id);
      const habit = await recordApply();
      if (habit) emitHabitChanged(habit);
      setFinished({
        previousStatus: job.status,
        progress: habit,
        copied: entry?.copied ?? [],
        useBaseResume: entry?.useBaseResume ?? false,
      });
      setJob((prev) => ({ ...prev, status: updated.status, application_date: updated.application_date }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const undo = async () => {
    if (!finished) return;
    setSaving(true);
    markJobMutated(job.job_id);
    try {
      const updated = await undoJobApplied(job.job_id, finished.previousStatus);
      markHomeChanged();
      setGoneFromList(job.job_id, false);
      setJob((prev) => ({ ...prev, status: updated.status, application_date: updated.application_date }));
      saveApplyProgress(job, {
        openedForm: true,
        copied: finished.copied,
        useBaseResume: finished.useBaseResume,
      });
      setFinished(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't undo that. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const header = <PhoneHeader title={job.job_title || "Apply"} subtitle={job.company} onBack={goBack} />;

  if (applied) {
    return (
      <div className="mx-auto flex h-full w-full max-w-xl flex-col">
        {header}
        <AppliedView job={job} finished={finished} nextJob={nextJob} busy={saving} onUndo={undo} />
      </div>
    );
  }

  const openForm = (label: string, className: string) => (
    <a
      href={jobFormUrl(job)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => saveApplyProgress(job, { openedForm: true })}
      className={className}
    >
      <ExternalLink className="size-5 shrink-0" aria-hidden />
      {label}
    </a>
  );

  return (
    <div className="mx-auto flex h-full w-full max-w-xl flex-col">
      {header}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <ResumeCard job={job} onJobChange={setJob} entry={entry} hasApiKey={hasApiKey} hasBaseResume={hasBaseResume} />
        <ApplyKitPanel
          variant="screen"
          job={job}
          candidateProfile={candidateProfile}
          screeningVault={vault}
          onSaveVault={async (next) => {
            setVault(await saveScreeningVault(next));
            toast.success("Saved");
          }}
          hasApiKey={hasApiKey}
          copiedIds={entry?.copied}
          onCopied={(id) => {
            const copied = readApplyProgress().find((e) => e.jobId === job.job_id)?.copied ?? [];
            if (!copied.includes(id)) saveApplyProgress(job, { copied: [...copied, id] });
          }}
        />
      </div>
      <PhoneActionBar>
        {entry?.openedForm ? (
          <div className="flex gap-2">
            {openForm("Open form again", `${phoneSecondary} flex-1 px-3 text-sm`)}
            <button type="button" onClick={markApplied} disabled={saving} className={`${phonePrimary} flex-1 px-3`}>
              {saving ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <CheckCircle2 className="size-5" aria-hidden />}
              I&apos;ve applied
            </button>
          </div>
        ) : (
          openForm("Open job form", `${phonePrimary} w-full`)
        )}
      </PhoneActionBar>
    </div>
  );
}

function AppliedView({
  job,
  finished,
  nextJob,
  busy,
  onUndo,
}: {
  job: Job;
  finished: Finished | null;
  nextJob: ApplyScreenProps["nextJob"];
  busy: boolean;
  onUndo: () => void;
}) {
  const today = finished?.progress;
  const left = today ? today.dailyApplyGoal - today.appliedTodayCount : 0;
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 overflow-y-auto px-6 text-center">
        <span
          className="mb-2 flex size-16 items-center justify-center rounded-full bg-success-soft text-success"
          style={{ animation: "var(--animate-pop-in)" }}
        >
          <CheckCircle2 className="size-8" aria-hidden />
        </span>
        <h2 className="text-xl font-bold text-foreground text-balance" role="status">
          {finished ? `Applied to ${job.company}` : `You've already applied to ${job.company}`}
        </h2>
        {today && (
          <p className="text-base text-muted-foreground">
            {left > 0
              ? `${today.appliedTodayCount} of ${today.dailyApplyGoal} for today's goal.`
              : `That's ${today.appliedTodayCount} today. Daily goal done!`}
          </p>
        )}
        {finished && <p className="text-sm text-muted-foreground">We&apos;ll tell you when it&apos;s time to follow up.</p>}
        {finished ? (
          <button
            type="button"
            onClick={onUndo}
            disabled={busy}
            className="mt-2 h-11 rounded-full px-4 text-sm font-semibold text-muted-foreground active:bg-muted disabled:opacity-50"
          >
            {busy ? "Undoing..." : "Undo"}
          </button>
        ) : (
          <Link href="/jobs/applied" className="mt-2 inline-flex h-11 items-center px-4 text-sm font-semibold text-primary">
            See it in Applied
          </Link>
        )}
      </div>
      <PhoneActionBar className="flex flex-col gap-2">
        {nextJob && (
          <Link href={`/jobs/${encodeURIComponent(nextJob.id)}/apply`} replace className={`${phonePrimary} w-full`}>
            <span className="truncate">Next: {nextJob.company || nextJob.title}</span>
          </Link>
        )}
        <Link href="/" replace className={`${nextJob ? phoneSecondary : phonePrimary} w-full`}>
          Done
        </Link>
      </PhoneActionBar>
    </>
  );
}
