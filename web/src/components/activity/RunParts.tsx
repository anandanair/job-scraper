"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, ChevronDown, CircleSlash, Info } from "lucide-react";
import type { RunReport, RunTone } from "@/lib/activity/runReport";
import { formatRunDuration } from "@/lib/activity/runReport";
import type { ActivityItem } from "@/lib/activity/stepProgress";
import { formatTimeLeftShort } from "@/lib/setup/firstRunProgress";
import { ScoreBadge, SiteCards, Spinner, useRemainingMs } from "@/components/setup/FirstRunParts";

/**
 * The right-side panel used by Live activity and run reports: full screen on phones, a wide
 * floating card from the small breakpoint up (rounded, inset from the edges, themed border).
 */
export const RUN_SHEET_CLASS =
  "gap-0 overflow-hidden border-border/70 shadow-2xl data-[side=right]:w-full data-[side=right]:sm:max-w-xl data-[side=right]:sm:inset-y-3 data-[side=right]:sm:right-3 data-[side=right]:sm:h-auto data-[side=right]:sm:rounded-3xl data-[side=right]:sm:border";

export const TONE_ICON_BG: Record<RunTone, string> = {
  running: "bg-primary-soft text-primary",
  done: "bg-success text-success-foreground",
  notes: "bg-success text-success-foreground",
  failed: "bg-warning-soft text-warning",
  stopped: "bg-muted text-subtle-foreground",
};

export const TONE_PILL: Record<RunTone, string> = {
  running: "bg-primary-soft text-primary-soft-foreground",
  done: "bg-success-soft text-success-soft-foreground",
  notes: "bg-success-soft text-success-soft-foreground",
  failed: "bg-warning-soft text-warning-soft-foreground",
  stopped: "bg-muted text-muted-foreground",
};

export function RunIcon({ tone, size = "size-4" }: { tone: RunTone; size?: string }) {
  if (tone === "running") return <Spinner className={size} />;
  if (tone === "done" || tone === "notes") return <Check aria-hidden className={size} strokeWidth={2.75} />;
  if (tone === "failed") return <AlertTriangle aria-hidden className={size} />;
  return <CircleSlash aria-hidden className={size} />;
}

export function RunPill({ report }: { report: RunReport }) {
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONE_PILL[report.tone]}`}>{report.pill}</span>
  );
}

/** Headline, progress bar and stat tiles; the last tile is time left (running) or time taken. */
export function RunStatusCard({ report }: { report: RunReport }) {
  const running = report.status === "running";
  const remainingMs = useRemainingMs(running ? report.etaAt : null);
  const timeTile = running
    ? { label: "Time left", value: remainingMs === null ? "Working it out" : formatTimeLeftShort(remainingMs) }
    : { label: "Took", value: formatRunDuration(report.durationSeconds) ?? "—" };
  const stats = [...report.stats, timeTile];

  return (
    <section className="relative overflow-hidden rounded-3xl border border-border/70 bg-linear-to-br from-hero-primary-start via-hero-primary-mid to-hero-primary-end p-5">
      <div className="pointer-events-none absolute -right-16 -top-20 size-52 rounded-full bg-primary/10 blur-3xl" aria-hidden />
      <div className="relative flex items-start gap-3.5">
        <span
          className={`flex size-11 shrink-0 items-center justify-center rounded-2xl shadow-sm ${
            running ? "bg-card text-primary" : TONE_ICON_BG[report.tone]
          }`}
        >
          <RunIcon tone={report.tone} size="size-5" />
        </span>
        <div className="min-w-0 flex-1" role={running ? "status" : undefined}>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base font-semibold leading-snug text-foreground text-balance">{report.title}</p>
            <RunPill report={report} />
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground text-pretty">{report.headline}</p>
        </div>
      </div>
      {running && (
        <progress
          className="setup-progress relative mt-5"
          max={100}
          value={Math.max(4, report.percent)}
          aria-label={`Progress: ${report.title}`}
        />
      )}
      <dl
        className={`relative mt-4 grid gap-2 ${
          stats.length >= 3 ? "grid-cols-3" : stats.length === 2 ? "grid-cols-2" : "grid-cols-1"
        }`}
      >
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl bg-card/80 px-3 py-2.5 shadow-xs">
            <dt className="text-[11px] font-medium text-muted-foreground">{s.label}</dt>
            <dd className="mt-0.5 text-lg font-bold tabular-nums text-foreground">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Plain notes worth a look (rate limits, jobs that failed). */
export function RunNotes({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null;
  return (
    <ul className="space-y-1.5 rounded-2xl border border-warning-border/60 bg-warning-soft/50 px-4 py-3" aria-label="Notes">
      {notes.map((note) => (
        <li key={note} className="flex items-start gap-2 text-sm text-warning-soft-foreground text-pretty">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {note}
        </li>
      ))}
    </ul>
  );
}

export function RunSites({ report }: { report: RunReport }) {
  if (report.sites.length === 0) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-foreground">Job sites</h3>
      <SiteCards sites={report.sites} />
    </section>
  );
}

function ItemRow({ item }: { item: ActivityItem }) {
  const content = (
    <>
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-raised text-xs font-bold text-foreground-secondary"
      >
        {(item.company || item.title || "?").trim().charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">{item.title || "Untitled job"}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {[item.company, item.state === "working" ? "Working on it now" : item.note].filter(Boolean).join(" · ")}
        </span>
      </span>
      {item.state === "working" ? (
        <Spinner className="size-4 shrink-0 text-primary" />
      ) : typeof item.score === "number" ? (
        <ScoreBadge score={item.score} />
      ) : item.state === "failed" ? (
        <AlertTriangle aria-label="Didn't work" className="size-4 shrink-0 text-warning" />
      ) : (
        <Check aria-hidden className="size-4 shrink-0 text-success" />
      )}
    </>
  );
  return (
    <li className="enter-rise">
      <Link
        href={`/jobs/${encodeURIComponent(item.id)}`}
        className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
      >
        {content}
      </Link>
    </li>
  );
}

/** The jobs a run handled: the current one first, then the first `initial`, with "Show all". */
export function RunItems({ report, initial = 10 }: { report: RunReport; initial?: number }) {
  const [showAll, setShowAll] = useState(false);
  const all: ActivityItem[] = [...(report.current ? [report.current] : []), ...report.items];

  if (all.length === 0) {
    if (!report.legacy || report.status === "running") return null;
    return (
      <p className="rounded-2xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground text-pretty">
        Job details weren&apos;t recorded for this run. Newer runs list every job they handled.
      </p>
    );
  }

  const shown = showAll ? all : all.slice(0, initial);
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{report.itemsHeading}</h3>
        <span className="rounded-full bg-surface-raised px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground-secondary">
          {report.items.length}
        </span>
      </div>
      <ul className="space-y-0.5 rounded-2xl border border-border/70 bg-card p-1.5">
        {shown.map((item) => (
          <ItemRow key={`${item.id}-${item.state}`} item={item} />
        ))}
      </ul>
      {all.length > initial && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          {showAll ? "Show fewer" : `Show all ${all.length}`}
          <ChevronDown className={`size-3.5 transition-transform ${showAll ? "rotate-180" : ""}`} aria-hidden />
        </button>
      )}
    </section>
  );
}

/** The steps of one session (find → score → tailor → clean up). */
export function RunTimeline({ steps }: { steps: RunReport[] }) {
  return (
    <ol className="relative space-y-3" aria-label="Steps">
      {steps.map((step, i) => (
        <li key={step.runId} className="relative flex gap-3">
          {i < steps.length - 1 && <span className="absolute left-[15px] top-8 h-[calc(100%-1rem)] w-px bg-border" aria-hidden />}
          <span className={`relative flex size-8 shrink-0 items-center justify-center rounded-xl ${TONE_ICON_BG[step.tone]}`}>
            <RunIcon tone={step.tone} size="size-3.5" />
          </span>
          <span className="min-w-0 flex-1 pt-0.5">
            <span className="block text-sm font-semibold text-foreground">{step.title}</span>
            <span className="block text-xs text-muted-foreground text-pretty">{step.headline}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
