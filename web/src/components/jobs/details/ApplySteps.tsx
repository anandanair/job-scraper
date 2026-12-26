"use client";

import Link from "next/link";
import { ArrowRight, Check, Download, ExternalLink, FileText, Loader2, Mail, Send, Sparkles } from "lucide-react";
import type { Job } from "@/types";
import { getStatusMeta, isAppliedStatus } from "@/lib/applied-status";
import { isBeingWritten, type ResumeStage } from "@/lib/tailoring/stage";

interface ApplyStepsProps {
  job: Job;
  jobLink: string;
  hasResume: boolean;
  hasCoverLetter: boolean;
  isTailoring: boolean;
  /** The resume that starts by itself after "Interested". */
  resumeStage: ResumeStage | null;
  isMarking: boolean;
  onTailor: () => void;
  onViewResume: () => void;
  /** Direct PDF download of the tailored resume (named Name_Company_Job_Title.pdf), when there is one. */
  resumeDownloadUrl?: string | null;
  onCoverLetter: () => void;
  onMarkApplied: () => void;
}

type StepId = "resume" | "letter" | "apply" | "mark";

/**
 * "Your steps to apply" checklist. Always points at one next step so the user
 * knows exactly what to do to finish the application.
 */
export default function ApplySteps({
  job,
  jobLink,
  hasResume,
  hasCoverLetter,
  isTailoring,
  resumeStage,
  isMarking,
  onTailor,
  onViewResume,
  resumeDownloadUrl,
  onCoverLetter,
  onMarkApplied,
}: ApplyStepsProps) {
  if (isAppliedStatus(job.status)) {
    const meta = getStatusMeta(job.status);
    const applied = job.application_date ? new Date(job.application_date) : null;
    return (
      <section className="rounded-2xl border border-success-border/70 bg-success-soft/40 p-4 shadow-xs">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
            <Check className="size-4" strokeWidth={3} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-foreground">You applied</p>
            <p className="text-xs text-muted-foreground">
              {applied && !isNaN(applied.getTime())
                ? applied.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                : "Date not recorded"}
              {meta && (
                <>
                  {" · "}
                  <span className="font-semibold text-foreground-secondary">{meta.label}</span>
                </>
              )}
            </p>
          </div>
        </div>
        <Link
          href={`/jobs/applied`}
          className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised"
        >
          Track it in Applied <ArrowRight className="size-3.5" />
        </Link>
      </section>
    );
  }

  const excluded = job.is_interested === false;
  const writing = isTailoring || isBeingWritten(resumeStage);
  const done: Record<StepId, boolean> = {
    resume: hasResume,
    letter: hasCoverLetter,
    apply: false,
    mark: false,
  };
  // The cover letter is optional, so it never blocks the "next" step.
  const next: StepId = !hasResume && !excluded ? "resume" : "apply";

  const steps: {
    id: StepId;
    title: string;
    hint: string;
    optional?: boolean;
    action: React.ReactNode;
  }[] = [
    {
      id: "resume",
      title: hasResume ? "Resume tailored" : writing ? "Writing your resume" : "Tailor your resume",
      hint: hasResume
        ? "Download it or open to edit"
        : excluded
          ? "Off for jobs you passed on"
          : writing
            ? "Takes about a minute. You can carry on."
            : resumeStage === "failed"
              ? "That didn't work. Try again."
              : resumeStage === "limit"
                ? "Today's limit is reached"
                : "AI fits your resume to this job",
      action: hasResume ? (
        // One split pill: "Open" to edit, plus a download icon. Compact, so the title never wraps.
        <span className="inline-flex h-8 shrink-0 items-stretch overflow-hidden rounded-full border border-border/70 bg-card text-xs font-semibold text-foreground-secondary shadow-xs">
          <button
            type="button"
            onClick={onViewResume}
            className="inline-flex items-center gap-1.5 px-3 transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <FileText className="size-3.5" aria-hidden />
            Open
          </button>
          {resumeDownloadUrl && (
            <a
              href={resumeDownloadUrl}
              download
              title="Download PDF"
              aria-label="Download the tailored resume as a PDF"
              className="inline-flex items-center border-l border-border/70 px-2.5 transition-colors hover:bg-success-soft hover:text-success-soft-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              <Download className="size-3.5" aria-hidden />
            </a>
          )}
        </span>
      ) : (
        <StepButton
          primary={next === "resume"}
          onClick={onTailor}
          disabled={writing || excluded}
          icon={writing ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
        >
          {writing ? "Writing…" : "Tailor"}
        </StepButton>
      ),
    },
    {
      id: "letter",
      title: hasCoverLetter ? "Cover letter ready" : "Write a cover letter",
      hint: hasCoverLetter ? "Copy it into the form" : "Only if the form asks for one",
      optional: true,
      action: (
        <StepButton onClick={onCoverLetter} icon={<Mail className="size-3.5" />}>
          {hasCoverLetter ? "Open" : "Write"}
        </StepButton>
      ),
    },
    {
      id: "apply",
      title: "Apply on their site",
      hint: "Opens the job post in a new tab",
      action: (
        <a
          href={jobLink}
          target="_blank"
          rel="noopener noreferrer"
          className={stepButtonClass(next === "apply")}
        >
          Apply <ExternalLink className="size-3.5" />
        </a>
      ),
    },
    {
      id: "mark",
      title: "Mark it as applied",
      hint: "Counts toward today's goal and your streak",
      action: (
        <StepButton
          onClick={onMarkApplied}
          disabled={isMarking}
          icon={isMarking ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
        >
          {isMarking ? "Saving…" : "Done"}
        </StepButton>
      ),
    },
  ];

  return (
    <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Your steps to apply</h2>
        <span className="text-[11px] font-medium text-muted-foreground">
          {hasResume || excluded ? "Ready to apply" : "About 10 minutes"}
        </span>
      </div>
      <ol className="space-y-1">
        {steps.map((step, i) => {
          const isDone = done[step.id];
          const isNext = step.id === next;
          return (
            <li
              key={step.id}
              className={`flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors ${
                isNext ? "bg-primary-soft/50 ring-1 ring-primary-border" : ""
              }`}
            >
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  isDone
                    ? "bg-success text-success-foreground"
                    : isNext
                      ? "bg-primary text-primary-foreground"
                      : "border border-border-strong text-muted-foreground"
                }`}
              >
                {isDone ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-semibold ${isDone ? "text-muted-foreground" : "text-foreground"}`}>
                  {step.title}
                  {step.optional && !isDone && (
                    <span className="ml-1.5 text-[10px] font-medium text-subtle-foreground">optional</span>
                  )}
                </span>
                <span className="block truncate text-[11px] text-muted-foreground" role={step.id === "resume" ? "status" : undefined}>
                  {step.hint}
                </span>
              </span>
              {step.action}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function stepButtonClass(primary: boolean) {
  return `inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
    primary
      ? "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90"
      : "border border-border/70 bg-card text-foreground-secondary hover:bg-surface-raised"
  }`;
}

function StepButton({
  children,
  icon,
  onClick,
  disabled,
  primary = false,
}: {
  children: React.ReactNode;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={stepButtonClass(primary)}>
      {icon}
      {children}
    </button>
  );
}
