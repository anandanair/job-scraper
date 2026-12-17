import Link from "next/link";
import { Archive, FileClock, FileSignature, Inbox, Star } from "lucide-react";
import type { DashboardStats } from "@/types";
import { card, cardHint, cardTitle, sectionLabel } from "./ui";

interface JobPipelineCardProps {
  stats: DashboardStats;
  newCount: number;
  matchesCount: number;
  tailoredCount: number;
}

export default function JobPipelineCard({ stats, newCount, matchesCount, tailoredCount }: JobPipelineCardProps) {
  const stages = [
    { label: "New jobs", value: newCount, href: "/jobs/new", icon: Inbox, tone: "bg-info-soft text-info" },
    { label: "Good matches", value: matchesCount, href: "/jobs/top-matches", icon: Star, tone: "bg-primary-soft text-primary" },
    { label: "Resume tailored", value: tailoredCount, href: "/jobs/tailored", icon: FileSignature, tone: "bg-success-soft text-success" },
  ];

  const sources = [
    { label: "LinkedIn", value: stats.linkedInJobsCount, dot: "bg-info" },
    { label: "MyCareersFuture", value: stats.careersFutureJobsCount, dot: "bg-teal" },
    { label: "RemoteOK", value: stats.remoteOkJobsCount ?? 0, dot: "bg-purple" },
    { label: "Company sites", value: stats.atsJobsCount ?? 0, dot: "bg-orange" },
  ];
  const sourceTotal = sources.reduce((n, s) => n + s.value, 0);

  return (
    <section className={`${card} flex h-full flex-col p-5`}>
      <h2 className={cardTitle}>Jobs ready for you</h2>
      <p className={`${cardHint} mt-0.5`}>Found, scored and prepared, not yet applied</p>

      <ul className="mt-4 space-y-1.5">
        {stages.map(({ label, value, href, icon: Icon, tone }) => (
          <li key={label}>
            <Link
              href={href}
              className="flex items-center gap-3 rounded-xl border border-border/60 px-3 py-2.5 transition-colors hover:border-border-strong hover:bg-muted/60"
            >
              <span className={`flex size-8 items-center justify-center rounded-lg ${tone}`}>
                <Icon className="size-4" />
              </span>
              <span className="text-sm font-medium text-foreground-secondary">{label}</span>
              <span className="ml-auto text-lg font-bold tabular-nums text-foreground">{value}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-medium">
        <span className="inline-flex items-center gap-1 rounded-full bg-surface-raised px-2 py-0.5 text-muted-foreground">
          <FileClock className="size-3" /> {stats.pendingScoreJobsCount} waiting for a score
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-surface-raised px-2 py-0.5 text-muted-foreground">
          <Archive className="size-3" /> {stats.expiredJobsCount} closed listings
        </span>
      </div>

      {sourceTotal > 0 && (
        <div className="mt-auto pt-4">
          <p className={`${sectionLabel} mb-2`}>Where jobs come from</p>
          <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
            {sources
              .filter((s) => s.value > 0)
              .map((s) => (
                <div
                  key={s.label}
                  className={`${s.dot} h-full`}
                  style={{ width: `${(s.value / sourceTotal) * 100}%`, minWidth: 4 }}
                />
              ))}
          </div>
          <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            {sources.map((s) => (
              <li key={s.label} className="flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${s.dot}`} />
                <span className="truncate text-muted-foreground">{s.label}</span>
                <span className="ml-auto font-semibold tabular-nums text-foreground-secondary">{s.value}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
