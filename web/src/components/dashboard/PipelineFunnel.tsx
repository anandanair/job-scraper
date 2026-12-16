import Link from "next/link";
import {
  Search,
  BarChart3,
  Star,
  FileSignature,
  CheckSquare,
  FileClock,
  Archive,
  Linkedin,
  SquareKanban,
  Globe,
  Building2,
} from "lucide-react";
import type { DashboardStats } from "@/types";

interface PipelineFunnelProps {
  stats: DashboardStats;
}

interface Stage {
  key: string;
  label: string;
  value: number;
  href: string;
  icon: React.ReactNode;
  barClasses: string;
  note?: string;
}

export default function PipelineFunnel({ stats }: PipelineFunnelProps) {
  // Snapshot stages: current state of active jobs. Applied is cumulative (all time).
  const snapshotStages: Stage[] = [
    {
      key: "scraped",
      label: "Scraped",
      value: stats.totalNewJobs,
      href: "/jobs/new",
      icon: <Search className="h-4 w-4" />,
      barClasses: "bg-border-strong",
      note: "active new jobs",
    },
    {
      key: "scored",
      label: "Scored",
      value: stats.scoredJobsCount,
      href: "/jobs/top-matches",
      icon: <BarChart3 className="h-4 w-4" />,
      barClasses: "bg-chart-1/60",
      note: "AI-evaluated",
    },
    {
      key: "matched",
      label: "Matched (50+)",
      value: stats.totalTopMatches,
      href: "/jobs/top-matches",
      icon: <Star className="h-4 w-4" />,
      barClasses: "bg-chart-1",
      note: "strong fits",
    },
    {
      key: "tailored",
      label: "Tailored",
      value: stats.customResumeJobsCount,
      href: "/jobs/tailored",
      icon: <FileSignature className="h-4 w-4" />,
      barClasses: "bg-chart-2",
      note: "custom resume ready",
    },
  ];

  const appliedStage: Stage = {
    key: "applied",
    label: "Applied",
    value: stats.totalAppliedJobs,
    href: "/jobs/applied",
    icon: <CheckSquare className="h-4 w-4" />,
    barClasses: "bg-chart-4",
    note: "all time",
  };

  const stages = [...snapshotStages, appliedStage];
  const maxValue = Math.max(...stages.map((s) => s.value), 1);

  const conversion = (from: number, to: number): string | null => {
    if (from <= 0) return null;
    return `${Math.round((to / from) * 100)}%`;
  };

  const renderStage = (stage: Stage, index: number) => {
    const isSnapshot = index < snapshotStages.length;
    const prevStage = index > 0 ? stages[index - 1] : null;
    const conversionRate =
      isSnapshot && prevStage && index < snapshotStages.length
        ? conversion(prevStage.value, stage.value)
        : null;

    return (
      <li key={stage.key}>
        <Link
          href={stage.href}
          className="group block rounded-xl px-3 py-2.5 transition-colors hover:bg-muted"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex items-center rounded-lg bg-surface-raised p-1.5 text-muted-foreground group-hover:bg-card">
                {stage.icon}
              </span>
              <span className="truncate text-sm font-medium text-foreground-secondary">
                {stage.label}
              </span>
              {stage.note && (
                <span className="hidden text-xs text-subtle-foreground sm:inline">
                  {stage.note}
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              {conversionRate && (
                <span className="rounded-full bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {conversionRate} of prev
                </span>
              )}
              <span className="text-sm font-bold tabular-nums text-foreground">
                {stage.value}
              </span>
            </div>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-raised">
            <div
              className={`h-full rounded-full ${stage.barClasses} transition-all duration-500`}
              style={{ width: `${Math.max((stage.value / maxValue) * 100, stage.value > 0 ? 2 : 0)}%` }}
            />
          </div>
        </Link>
      </li>
    );
  };

  return (
    <section className="mb-8 rounded-2xl border border-border bg-card p-6 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Job Pipeline
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Where your active opportunities stand right now
          </p>
        </div>
      </div>

      <ol className="space-y-1">{stages.map(renderStage)}</ol>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning-soft-foreground">
          <FileClock className="h-3.5 w-3.5" />
          {stats.pendingScoreJobsCount} awaiting scoring
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-raised px-2.5 py-1 text-xs font-medium text-muted-foreground">
          <Archive className="h-3.5 w-3.5" />
          {stats.expiredJobsCount} expired
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-info-soft px-2.5 py-1 text-xs font-medium text-info-soft-foreground">
          <Linkedin className="h-3.5 w-3.5" />
          {stats.linkedInJobsCount} LinkedIn
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-2.5 py-1 text-xs font-medium text-teal-soft-foreground">
          <SquareKanban className="h-3.5 w-3.5" />
          {stats.careersFutureJobsCount} MyCareersFuture
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-soft px-2.5 py-1 text-xs font-medium text-purple-soft-foreground">
          <Globe className="h-3.5 w-3.5" />
          {stats.remoteOkJobsCount ?? 0} RemoteOK
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-medium text-primary-soft-foreground">
          <Building2 className="h-3.5 w-3.5" />
          {stats.atsJobsCount ?? 0} Direct ATS
        </span>
      </div>
    </section>
  );
}
