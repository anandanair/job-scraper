"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Check, Loader2, Minus } from "lucide-react";
import type { FirstRunJob } from "@/lib/setup/firstRun";
import { formatTimeLeft, SiteProgress } from "@/lib/setup/firstRunProgress";

/** Milliseconds left until `etaAt`, ticking every second. Null when unknown. */
export function useRemainingMs(etaAt: string | null | undefined): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!etaAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [etaAt]);
  if (!etaAt) return null;
  const eta = Date.parse(etaAt);
  return Number.isFinite(eta) ? eta - now : null;
}

/** "~3 min left", counting down every second from the worker's estimate. Null when unknown. */
export function useTimeLeft(etaAt: string | null | undefined): string | null {
  const ms = useRemainingMs(etaAt);
  return ms === null ? null : formatTimeLeft(ms);
}

const PROVIDER_LABELS: Record<string, string> = {
  linkedin: "LinkedIn",
  careers_future: "MyCareersFuture",
  greenhouse: "Company job board",
  lever: "Company job board",
  ashby: "Company job board",
  remote_ok: "RemoteOK",
};

export function providerLabel(provider: string | null | undefined): string {
  return (provider && PROVIDER_LABELS[provider]) || "Job site";
}

const STATE_LABEL: Record<SiteProgress["state"], string> = {
  queued: "Waiting",
  searching: "Searching",
  done: "Done",
  failed: "Didn't work",
  skipped: "Skipped",
};

const STATE_PILL: Record<SiteProgress["state"], string> = {
  queued: "bg-muted text-muted-foreground",
  searching: "bg-primary-soft text-primary-soft-foreground",
  done: "bg-success-soft text-success-soft-foreground",
  failed: "bg-warning-soft text-warning-soft-foreground",
  skipped: "bg-muted text-subtle-foreground",
};

const ICON_TONE: Record<SiteProgress["state"], string> = {
  done: "bg-success text-success-foreground",
  searching: "bg-primary-soft text-primary",
  failed: "bg-warning-soft text-warning",
  skipped: "bg-muted text-subtle-foreground",
  queued: "bg-muted text-subtle-foreground",
};

/** Spinner that slows down instead of stopping for people who prefer less motion. */
export function Spinner({ className = "" }: { className?: string }) {
  return <Loader2 aria-hidden className={`animate-spin motion-reduce:animate-[spin_3s_linear_infinite] ${className}`} />;
}

function SiteIcon({ state, size = "size-4" }: { state: SiteProgress["state"]; size?: string }) {
  if (state === "done") return <Check aria-hidden className={size} strokeWidth={2.75} />;
  if (state === "searching") return <Spinner className={size} />;
  if (state === "failed") return <AlertTriangle aria-hidden className={size} />;
  if (state === "skipped") return <Minus aria-hidden className={size} />;
  return <span aria-hidden className="size-1.5 rounded-full bg-current" />;
}

function siteLine(site: SiteProgress): string {
  if (site.state === "searching") return site.detail || "Searching";
  if (site.state === "queued") return "Starting in a moment";
  if (site.state === "done" && site.summary) return site.error ? `${site.summary} ${site.error}` : site.summary;
  if (site.state === "done") {
    const found = site.found === 0 ? "No new jobs this time" : site.found === 1 ? "Found 1 new job" : `Found ${site.found} new jobs`;
    // A site can finish with jobs and still have stopped early (e.g. LinkedIn asked us to slow down).
    return site.error ? `${found}. ${site.error}` : found;
  }
  return site.error || (site.state === "failed" ? "Didn't work this time" : "Skipped");
}

/** A card per job site: its state, what it's doing now (wrapped, never cut off) and jobs found. */
export function SiteCards({ sites }: { sites: SiteProgress[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-3" aria-label="Job sites">
      {sites.map((site) => {
        const active = site.state === "searching";
        return (
          <li
            key={site.id}
            className={`flex gap-3 rounded-2xl border p-4 transition-colors duration-500 ${
              active ? "border-primary-border bg-primary-soft/40" : "border-border/70 bg-card"
            }`}
          >
            <span
              className={`flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-500 ${ICON_TONE[site.state]}`}
            >
              <SiteIcon state={site.state} />
            </span>
            <span className="min-w-0 flex-1 space-y-1">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-semibold text-foreground">{site.label}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATE_PILL[site.state]}`}>
                  {STATE_LABEL[site.state]}
                </span>
              </span>
              <span className="block text-[13px] leading-snug text-muted-foreground text-pretty">{siteLine(site)}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Compact chips for the dashboard banner. */
export function SiteChips({ sites }: { sites: SiteProgress[] }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {sites
        .filter((s) => s.state !== "skipped")
        .map((site) => (
          <span
            key={site.id}
            className="inline-flex items-center gap-1 rounded-full bg-card/70 px-2 py-0.5 text-[11px] font-medium text-foreground-secondary"
          >
            <span className={`flex size-3.5 items-center justify-center rounded-full ${ICON_TONE[site.state]}`}>
              <SiteIcon state={site.state} size="size-2.5" />
            </span>
            {site.label}
            {site.found > 0 && <span className="tabular-nums text-muted-foreground">· {site.found}</span>}
          </span>
        ))}
    </span>
  );
}

function scoreTone(score: number): string {
  if (score >= 80) return "bg-success-soft text-success-soft-foreground border-success-border";
  if (score >= 65) return "bg-primary-soft text-primary-soft-foreground border-primary-border";
  return "bg-warning-soft text-warning-soft-foreground border-warning-border";
}

export function ScoreBadge({ score, large = false }: { score: number; large?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border font-bold tabular-nums animate-pop-in ${scoreTone(
        score
      )} ${large ? "h-9 min-w-12 px-2.5 text-sm" : "h-7 min-w-11 px-2 text-xs"}`}
      aria-label={`Match score ${score}%`}
    >
      {score}%
    </span>
  );
}

function CompanyMark({ company }: { company: string | null }) {
  const letter = (company || "?").trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      aria-hidden
      className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-raised text-sm font-bold text-foreground-secondary"
    >
      {letter}
    </span>
  );
}

function FeedSkeleton() {
  return (
    <div className="space-y-2" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3 rounded-xl p-2.5" style={{ opacity: 1 - i * 0.25 }}>
          <span className="size-10 shrink-0 rounded-xl bg-muted motion-safe:animate-pulse" />
          <span className="flex-1 space-y-2">
            <span className="block h-3 w-3/5 rounded-full bg-muted motion-safe:animate-pulse" />
            <span className="block h-2.5 w-2/5 rounded-full bg-muted motion-safe:animate-pulse" />
          </span>
          <span className="h-7 w-11 rounded-full bg-muted motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}

/** Jobs as they arrive, newest first, each with its score or "Scoring…". */
export function JobFeed({ jobs, scoringOff }: { jobs: FirstRunJob[]; scoringOff?: boolean }) {
  if (jobs.length === 0) {
    return (
      <div className="space-y-3">
        <FeedSkeleton />
        <p className="text-center text-sm text-muted-foreground text-pretty">
          New jobs show up here the moment we find them.
        </p>
      </div>
    );
  }
  return (
    <ul className="space-y-1" aria-label="Jobs found so far">
      {jobs.map((job) => (
        <li key={job.job_id} className="enter-rise flex items-center gap-3 rounded-xl p-2.5 hover:bg-muted/60">
          <CompanyMark company={job.company} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-foreground">{job.job_title || "Untitled job"}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {[job.company, providerLabel(job.provider)].filter(Boolean).join(" · ")}
            </span>
          </span>
          {typeof job.total_score === "number" ? (
            <ScoreBadge score={job.total_score} />
          ) : scoringOff ? (
            <span className="shrink-0 text-xs text-subtle-foreground">Not scored yet</span>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
              <Spinner className="size-3" /> Scoring
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
