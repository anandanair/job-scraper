"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Check, Loader2, Minus } from "lucide-react";
import type { FirstRunJob } from "@/lib/setup/firstRun";
import { formatTimeLeft, SiteProgress } from "@/lib/setup/firstRunProgress";

/** "~3 min left", counting down every second from the worker's estimate. Null when unknown. */
export function useTimeLeft(etaAt: string | null | undefined): string | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!etaAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [etaAt]);
  if (!etaAt) return null;
  const eta = Date.parse(etaAt);
  return Number.isFinite(eta) ? formatTimeLeft(eta - now) : null;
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

function siteLine(site: SiteProgress): string {
  if (site.state === "searching") return site.detail || "Searching";
  if (site.state === "queued") return "Waiting to start";
  if (site.state === "done") return site.found === 1 ? "1 new job" : `${site.found} new jobs`;
  return site.error || (site.state === "failed" ? "Didn't work this time" : "Skipped");
}

function SiteIcon({ state }: { state: SiteProgress["state"] }) {
  if (state === "done") return <Check className="size-3.5" strokeWidth={2.75} />;
  if (state === "searching") return <Loader2 className="size-3.5 animate-spin" />;
  if (state === "failed") return <AlertTriangle className="size-3.5" />;
  if (state === "skipped") return <Minus className="size-3.5" />;
  return <span className="size-1.5 rounded-full bg-current" />;
}

const ICON_TONE: Record<SiteProgress["state"], string> = {
  done: "bg-success text-success-foreground",
  searching: "bg-primary-soft text-primary ring-1 ring-primary/40",
  failed: "bg-warning-soft text-warning",
  skipped: "bg-muted text-subtle-foreground",
  queued: "bg-muted text-subtle-foreground",
};

/** One row per job site: what it's doing now and how many jobs it found. */
export function SiteList({ sites }: { sites: SiteProgress[] }) {
  return (
    <ul className="space-y-2.5" aria-label="Job sites">
      {sites.map((site) => (
        <li key={site.id} className="flex items-center gap-3">
          <span
            className={`flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors duration-500 ${ICON_TONE[site.state]}`}
          >
            <SiteIcon state={site.state} />
          </span>
          <span className="min-w-0 flex-1">
            <span
              className={`block text-sm font-semibold ${
                site.state === "skipped" ? "text-muted-foreground" : "text-foreground"
              }`}
            >
              {site.label}
            </span>
            <span className="block truncate text-xs text-muted-foreground">{siteLine(site)}</span>
          </span>
        </li>
      ))}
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
              {site.state === "searching" ? (
                <Loader2 className="size-2.5 animate-spin" />
              ) : site.state === "done" ? (
                <Check className="size-2.5" strokeWidth={3} />
              ) : site.state === "failed" ? (
                <AlertTriangle className="size-2.5" />
              ) : null}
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
      )} ${large ? "h-9 min-w-12 px-2.5 text-sm" : "h-6 min-w-10 px-2 text-xs"}`}
    >
      {score}%
    </span>
  );
}

/** Jobs as they arrive, newest first, each with its score or "Scoring…". */
export function JobFeed({ jobs, scoringOff }: { jobs: FirstRunJob[]; scoringOff?: boolean }) {
  if (jobs.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        New jobs will show up here as soon as we find them.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border/60" aria-live="polite" aria-label="Jobs found so far">
      {jobs.map((job) => (
        <li key={job.job_id} className="flex items-center gap-3 py-2.5 animate-card-enter">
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
            <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
              <Loader2 className="size-3 animate-spin" /> Scoring…
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
