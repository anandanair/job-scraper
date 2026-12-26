"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, ExternalLink, Heart, Lightbulb, Loader2, ThumbsDown } from "lucide-react";
import { toast } from "sonner";
import type { Job } from "@/types";
import MarkdownRenderer from "@/components/jobs/MarkdownRenderer";
import PhoneHeader, { PhoneActionBar, phonePrimary, phoneSecondary, useGoBack } from "@/components/phone/PhoneHeader";
import LikeNotes from "@/components/jobs/LikeNotes";
import LimitNotes from "@/components/jobs/LimitNotes";
import ExplanationNote from "@/components/jobs/ExplanationNote";
import type { Explanation } from "@/components/jobs/details/useExplanation";
import Points from "@/components/phone/Points";
import { useTellUsWhy } from "@/components/jobs/pass/PassReasonDialog";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import { patchJob } from "@/components/home/useTriageActions";
import { APPLIED_STATUSES, type AppliedStatus } from "@/lib/applied-status";
import { clearApplyProgress } from "@/lib/apply/progress";
import { markHomeChanged, sortedJobs } from "@/lib/home-refresh";
import { realValue } from "@/lib/job-format";
import { setGoneFromList } from "@/lib/jobs-list-memory";
import { reasonsAgainst, reasonsFor } from "@/lib/scoring/explained";
import { isBeingWritten, type ResumeStage } from "@/lib/tailoring/stage";

/** Longer descriptions start folded. */
const SHORT_DESCRIPTION = 700;

export interface PhoneJobTool {
  title: string;
  hint: string;
  icon: React.ReactNode;
  onClick: () => void;
  busy?: boolean;
}

/** Phones: a job's page, built around one question: is this worth applying to? */
export default function PhoneJobView({
  job,
  jobLink,
  salary,
  foundLine,
  tools,
  explanation,
  resumeStage,
  savingInterest,
  moveCard,
  onToggleKeep,
}: {
  job: Job;
  jobLink: string;
  salary: string | null;
  foundLine: string;
  tools: PhoneJobTool[];
  explanation: Explanation;
  resumeStage: ResumeStage | null;
  savingInterest: boolean;
  moveCard: React.ReactNode;
  onToggleKeep: () => Promise<void>;
}) {
  const router = useRouter();
  const source = useSearchParams().get("source");
  const goBack = useGoBack(source?.startsWith("/") && !source.startsWith("//") ? source : "/jobs/matches");
  const { markJobMutated } = useRealtimeJobs();
  const tellUsWhy = useTellUsWhy();
  const [saving, setSaving] = useState<"keep" | "pass" | null>(null);

  const kept = job.is_interested === true;
  const applied = APPLIED_STATUSES.includes(job.status as AppliedStatus);
  const busy = savingInterest || saving !== null;
  const score = job.total_score ?? job.resume_score;
  const reasons = reasonsFor(job);
  const gaps = reasonsAgainst(job);
  const { red_flags: flags = [], actionable_advice: tip } = job.score_breakdown ?? {};
  const facts = [realValue(job.location), realValue(job.workplace_type), realValue(job.level)].filter(Boolean);

  /** Saves the decision and returns to the list or the sorting screen, which then leaves this job out. */
  const decide = async (keep: boolean) => {
    setSaving(keep ? "keep" : "pass");
    markJobMutated(job.job_id);
    try {
      await patchJob(job.job_id, { is_interested: keep });
      sortedJobs.add(job.job_id);
      markHomeChanged();
      if (!keep) {
        setGoneFromList(job.job_id);
        clearApplyProgress(job.job_id);
      }
      toast.success(keep ? "Kept. It's ready on Home." : "Hidden from your list", {
        action: { label: "Undo", onClick: () => void undo() },
        ...(keep ? {} : { cancel: tellUsWhy(job) }),
        duration: 8000,
      });
      goBack();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save that. Try again.");
      setSaving(null);
    }
  };

  /** Puts the job back and opens it again, since its list may already show something else. */
  const undo = async () => {
    markJobMutated(job.job_id);
    try {
      await patchJob(job.job_id, { is_interested: job.is_interested ?? null });
      sortedJobs.delete(job.job_id);
      setGoneFromList(job.job_id, false);
      markHomeChanged();
      router.push(`/jobs/${encodeURIComponent(job.job_id)}${source ? `?source=${encodeURIComponent(source)}` : ""}`);
    } catch {
      toast.error("Couldn't undo that. Check your connection and try again.");
    }
  };

  const keep = async () => {
    if (source === "/sort" && !kept) return decide(true);
    await onToggleKeep();
    sortedJobs.add(job.job_id);
    markHomeChanged();
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-xl flex-col md:hidden">
      <PhoneHeader
        title={job.company}
        onBack={goBack}
        action={
          <a
            href={jobLink}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open job post"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-foreground active:bg-muted"
          >
            <ExternalLink className="size-5" aria-hidden />
          </a>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-4">
        <div className="flex items-start justify-between gap-4">
          <h2 className="min-w-0 text-xl font-bold leading-snug text-foreground text-balance">{job.job_title}</h2>
          {score != null && (
            <span className="shrink-0 text-right">
              <span className="block text-3xl font-extrabold leading-none tabular-nums text-foreground">{score}%</span>
              <span className="text-sm text-muted-foreground">match</span>
            </span>
          )}
        </div>
        {facts.length > 0 && <p className="mt-2 text-base capitalize text-foreground-secondary">{facts.join(" · ")}</p>}
        {salary && <p className="mt-1 text-base font-medium text-foreground">{salary}</p>}
        <p className="mt-1 text-sm text-muted-foreground">{foundLine}</p>

        {applied && (
          <p className="mt-4 flex items-center gap-2 rounded-2xl bg-success-soft px-4 py-3 text-base font-medium text-success-soft-foreground">
            <CheckCircle2 className="size-5 shrink-0" aria-hidden /> You applied to this job
          </p>
        )}

        <div className="mt-6 flex flex-col gap-6">
          {moveCard}
          {resumeStage && (
            <p role="status" className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-4 text-base text-foreground-secondary">
              {isBeingWritten(resumeStage) && <Loader2 className="size-5 shrink-0 animate-spin text-primary" aria-hidden />}
              {isBeingWritten(resumeStage)
                ? "Writing your resume for this job. It takes about a minute, and you can carry on."
                : resumeStage === "limit"
                  ? "Today's resumes are used up. This one is written later."
                  : "Writing your resume didn't work. Shortlisted tries again later."}
            </p>
          )}
          <ExplanationNote explanation={explanation} large />
          <LimitNotes job={job} large />
          <LikeNotes job={job} large />
          {reasons.length > 0 && <Points kind="fit" items={reasons} full />}
          {gaps.length > 0 && <Points kind="missing" items={gaps} full />}
          {flags.length > 0 && (
            <Note icon={<AlertTriangle className="size-4 text-warning" aria-hidden />} title="Good to know" className="bg-warning-soft/60">
              <ul className="list-disc space-y-1 pl-4">
                {flags.map((flag) => (
                  <li key={flag}>{flag}</li>
                ))}
              </ul>
            </Note>
          )}
          {tip && (
            <Note icon={<Lightbulb className="size-4 text-primary" aria-hidden />} title="Tip for this application" className="bg-primary-soft/50">
              <p>{tip}</p>
            </Note>
          )}
          <Description text={job.description} />

          <section>
            <h3 className="mb-2 text-sm font-semibold text-foreground">More</h3>
            <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card">
              {tools.map((tool) => (
                <li key={tool.title}>
                  <button
                    type="button"
                    onClick={tool.onClick}
                    disabled={tool.busy}
                    className="flex min-h-16 w-full items-center gap-3 px-3.5 py-2.5 text-left active:bg-muted disabled:opacity-60"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-raised text-muted-foreground">
                      {tool.busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : tool.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-medium text-foreground">{tool.title}</span>
                      <span className="block text-sm text-muted-foreground">{tool.hint}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-subtle-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      <PhoneActionBar className="flex gap-2">
        {applied ? (
          <Link href="/jobs/applied" className={`${phonePrimary} w-full`}>
            See it in Applied
          </Link>
        ) : (
          <>
            <button type="button" onClick={() => void decide(false)} disabled={busy} className={`${phoneSecondary} flex-1 px-3`}>
              {saving === "pass" ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <ThumbsDown className="size-5" aria-hidden />}
              Pass
            </button>
            <button
              type="button"
              onClick={() => void keep()}
              disabled={busy}
              aria-pressed={kept}
              className={`${phoneSecondary} flex-1 px-3`}
            >
              {saving === "keep" ? (
                <Loader2 className="size-5 animate-spin" aria-hidden />
              ) : (
                <Heart className={`size-5 ${kept ? "fill-primary text-primary" : ""}`} aria-hidden />
              )}
              {kept ? "Kept" : "Keep"}
            </button>
            <Link href={`/jobs/${encodeURIComponent(job.job_id)}/apply`} className={`${phonePrimary} flex-1 px-3`}>
              Apply
            </Link>
          </>
        )}
      </PhoneActionBar>
    </div>
  );
}

function Note({
  icon,
  title,
  className,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`rounded-2xl p-4 ${className}`}>
      <h3 className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-foreground">
        {icon} {title}
      </h3>
      <div className="text-base leading-snug text-foreground-secondary">{children}</div>
    </section>
  );
}

function Description({ text }: { text: string | null | undefined }) {
  const long = (text?.length ?? 0) > SHORT_DESCRIPTION;
  const [open, setOpen] = useState(!long);
  if (!text) return null;
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-foreground">About the job</h3>
      <div
        className={`prose max-w-none break-words text-foreground-secondary ${
          open ? "" : "max-h-52 overflow-hidden mask-b-from-50%"
        }`}
      >
        <MarkdownRenderer content={text} />
      </div>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-1 inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-full border border-border bg-card text-base font-semibold text-foreground active:bg-muted"
        >
          Read the full description <ChevronDown className="size-4" aria-hidden />
        </button>
      )}
    </section>
  );
}
