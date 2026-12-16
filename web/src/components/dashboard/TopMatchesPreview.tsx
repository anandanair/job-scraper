import Link from "next/link";
import {
  BuildingIcon,
  MapPinIcon,
  ArrowRight,
  Star,
  Flame,
  Inbox,
} from "lucide-react";
import type { Job } from "@/types";

interface TopMatchesPreviewProps {
  jobs: Job[];
}

function getScoreBadgeClasses(score: number): string {
  if (score >= 80) return "bg-success-soft text-success-soft-foreground border-success-border";
  if (score >= 60) return "bg-blue-soft text-blue-soft-foreground border-blue-border";
  if (score >= 40) return "bg-warning-soft text-warning-soft-foreground border-warning-border";
  return "bg-danger-soft text-danger-soft-foreground border-danger-border";
}

export default function TopMatchesPreview({ jobs }: TopMatchesPreviewProps) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Top Matches
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Your highest-scoring opportunities
          </p>
        </div>
        <Link
          href="/jobs/top-matches"
          className="inline-flex items-center gap-1 text-sm font-medium text-primary transition-colors hover:text-primary-soft-foreground"
        >
          View all
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {jobs.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-10 text-center">
          <span className="mb-3 inline-flex items-center rounded-full bg-surface-raised p-3">
            <Inbox className="h-6 w-6 text-subtle-foreground" />
          </span>
          <h3 className="text-sm font-semibold text-foreground">
            No matches yet
          </h3>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Once jobs are scraped and scored, your best fits will appear here.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {jobs.map((job) => (
            <li key={job.job_id}>
              <Link
                href={`/jobs/top-matches?selectedJobId=${job.job_id}`}
                className="group flex items-center justify-between gap-4 rounded-xl px-3 py-3 transition-colors hover:bg-muted"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary-soft-foreground">
                    {job.job_title}
                  </p>
                  <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <BuildingIcon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{job.company}</span>
                    </span>
                    <span className="hidden min-w-0 items-center gap-1 sm:inline-flex">
                      <MapPinIcon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{job.location}</span>
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {job.resume_score_stage === "custom" && (
                    <span className="hidden rounded-full border border-success-border bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success-soft-foreground sm:inline">
                      ✨ Tailored
                    </span>
                  )}
                  {job.dream_score !== null && job.dream_score !== undefined && (
                    <span
                      title={`Dream Company/Role Score: ${job.dream_score}%`}
                      className="hidden rounded-full border border-warning-border bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-warning-soft-foreground sm:inline-flex items-center gap-0.5"
                    >
                      <Flame className="h-2.5 w-2.5 text-warning fill-warning" />
                      {job.dream_score}%
                    </span>
                  )}
                  {(() => {
                    const displayScore = job.total_score ?? job.resume_score;
                    return (
                      <span
                        title={
                          job.total_score != null
                            ? `Overall Fit: ${job.total_score}% (ATS: ${job.resume_score ?? "—"}%, Dream: ${job.dream_score ?? "—"}%)`
                            : `ATS Score: ${job.resume_score ?? "—"}%`
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${getScoreBadgeClasses(displayScore ?? 0)}`}
                      >
                        <Star className="h-3 w-3" />
                        {displayScore != null ? `${displayScore}%` : "—"}
                      </span>
                    );
                  })()}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
