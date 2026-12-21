"use client";

import { forwardRef } from "react";
import { FileCheck2, Mail, ThumbsDown } from "lucide-react";
import type { Job } from "@/types";
import { getCompanyAvatarClass, getCompanyInitials } from "@/lib/applied-status";

const DAY_MS = 24 * 60 * 60 * 1000;

function scoreTone(score: number) {
  if (score >= 80) return "bg-success-soft text-success-soft-foreground";
  if (score >= 60) return "bg-primary-soft text-primary-soft-foreground";
  if (score >= 40) return "bg-warning-soft text-warning-soft-foreground";
  return "bg-surface-raised text-muted-foreground";
}

const notSpecified = (v: string | null | undefined) => !v || /^not (specified|applicable)$/i.test(v.trim());

interface JobRowProps {
  job: Job;
  selected: boolean;
  onSelect: () => void;
  onPass: () => void;
}

/** One job in the list: who, what, where, match score, and a quick "Not for me". */
const JobRow = forwardRef<HTMLLIElement, JobRowProps>(function JobRow({ job, selected, onSelect, onPass }, ref) {
  const score = job.total_score ?? job.resume_score;
  const isNew = job.scraped_at && Date.now() - new Date(job.scraped_at).getTime() < DAY_MS;
  const hasResume = Boolean(job.customized_resume_id || job.customized_resumes);
  const hasLetter = Array.isArray(job.cover_letters) ? job.cover_letters.length > 0 : Boolean(job.cover_letters?.id);
  const salary =
    job.salary_min || job.salary_max
      ? `${job.salary_currency || ""} ${[job.salary_min, job.salary_max]
          .filter(Boolean)
          .map((n) => (Number(n) >= 1000 ? `${Math.round(Number(n) / 100) / 10}k` : String(n)))
          .join("–")}`.trim()
      : null;

  return (
    <li ref={ref} className="group relative">
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className={`flex w-full items-start gap-3 rounded-2xl px-3 py-3 text-left transition-colors cursor-pointer ${
          selected ? "bg-primary-soft/50 ring-1 ring-primary-border" : "hover:bg-muted/70"
        }`}
      >
        <span
          className={`relative mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-[11px] font-bold ${getCompanyAvatarClass(job.company)}`}
          aria-hidden
        >
          {getCompanyInitials(job.company)}
          {isNew && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-primary ring-2 ring-card" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className={`line-clamp-2 text-sm font-semibold leading-snug ${selected ? "text-foreground" : "text-foreground"}`}>
              {job.job_title}
            </span>
            {score != null && (
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${scoreTone(score)}`}>
                {score}%
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {job.company}
            {!notSpecified(job.location) && <span className="text-subtle-foreground"> · {job.location}</span>}
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-1">
            {isNew && (
              <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold text-primary-soft-foreground">New</span>
            )}
            {job.rescued_by && (
              <span
                className="rounded-full bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold text-primary-soft-foreground"
                title="Our filters skipped this job, and a check found it was a good match"
              >
                Rescued
              </span>
            )}
            {!notSpecified(job.workplace_type) && (
              <span className="rounded-full bg-surface-raised px-1.5 py-0.5 text-[10px] font-medium capitalize text-muted-foreground">
                {job.workplace_type}
              </span>
            )}
            {salary && (
              <span className="rounded-full bg-surface-raised px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{salary}</span>
            )}
            {hasResume && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-success-soft px-1.5 py-0.5 text-[10px] font-semibold text-success-soft-foreground" title="Tailored resume ready">
                <FileCheck2 className="size-3" /> Resume
              </span>
            )}
            {hasLetter && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-surface-raised px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground" title="Cover letter written">
                <Mail className="size-3" /> Letter
              </span>
            )}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onPass}
        title="Not for me"
        aria-label={`Not for me: ${job.job_title}`}
        className="absolute bottom-2.5 right-2.5 hidden size-7 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground shadow-xs transition-colors hover:border-danger-border hover:text-danger group-hover:flex focus-visible:flex cursor-pointer"
      >
        <ThumbsDown className="size-3.5" />
      </button>
    </li>
  );
});

export default JobRow;
