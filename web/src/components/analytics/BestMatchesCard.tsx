import Link from "next/link";
import { ArrowRight, Flame, Inbox, Rocket, Sparkles } from "lucide-react";
import { WHAT_YOU_WANT } from "@/lib/plan/labels";
import type { Job } from "@/types";
import { getCompanyAvatarClass, getCompanyInitials } from "@/lib/applied-status";
import { card, cardHint, cardTitle, primaryPill } from "./ui";

function scoreClass(score: number): string {
  if (score >= 80) return "text-success";
  if (score >= 60) return "text-primary";
  if (score >= 40) return "text-warning";
  return "text-muted-foreground";
}

export default function BestMatchesCard({ jobs }: { jobs: Job[] }) {
  return (
    <section className={`${card} flex h-full flex-col p-5`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className={cardTitle}>Best jobs waiting for you</h2>
          <p className={`${cardHint} mt-0.5`}>Your highest matches you haven&apos;t applied to</p>
        </div>
        {jobs.length > 0 && (
          <Link href="/" className={primaryPill}>
            <Rocket className="size-3.5" /> Start applying
          </Link>
        )}
      </div>

      {jobs.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-10 text-center">
          <span className="mb-3 inline-flex rounded-full bg-surface-raised p-3">
            <Inbox className="size-5 text-subtle-foreground" />
          </span>
          <p className="text-sm font-semibold text-foreground">No matches yet</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Once new jobs are found and scored, your best fits show up here.
          </p>
        </div>
      ) : (
        <ul className="-mx-2 flex-1 space-y-0.5">
          {jobs.map((job) => {
            const score = job.total_score ?? job.resume_score;
            return (
              <li key={job.job_id}>
                <Link
                  href={`/jobs/top-matches?selectedJobId=${job.job_id}`}
                  className="group flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-muted"
                >
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-full bg-linear-to-br text-[11px] font-bold ${getCompanyAvatarClass(job.company)}`}
                  >
                    {getCompanyInitials(job.company)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">
                      {job.job_title}
                    </span>
                    <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                      <span className="truncate">{job.company}</span>
                      {job.location && (
                        <span className="hidden truncate text-subtle-foreground sm:inline">· {job.location}</span>
                      )}
                    </span>
                  </span>
                  {job.resume_score_stage === "custom" && (
                    <span
                      title="Tailored resume ready"
                      className="hidden size-6 shrink-0 items-center justify-center rounded-full bg-success-soft text-success sm:inline-flex"
                    >
                      <Sparkles className="size-3.5" />
                    </span>
                  )}
                  {job.dream_score != null && job.dream_score >= 70 && (
                    <span
                      title={`${WHAT_YOU_WANT}: ${job.dream_score}%`}
                      className="hidden size-6 shrink-0 items-center justify-center rounded-full bg-streak-soft text-streak sm:inline-flex"
                    >
                      <Flame className="size-3.5" />
                    </span>
                  )}
                  <span
                    title={
                      job.total_score != null
                        ? `Match ${job.total_score}% (can you get it ${job.resume_score ?? "—"}%, what you want ${job.dream_score ?? "—"}%)`
                        : `Resume match ${job.resume_score ?? "—"}%`
                    }
                    className={`w-11 shrink-0 text-right text-sm font-bold tabular-nums ${scoreClass(score ?? 0)}`}
                  >
                    {score != null ? `${score}%` : "—"}
                  </span>
                  <ArrowRight className="size-3.5 shrink-0 text-subtle-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
