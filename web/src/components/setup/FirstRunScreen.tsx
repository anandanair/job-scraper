"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, CircleHelp, PartyPopper, RotateCcw, SearchX } from "lucide-react";
import { FIRST_RUN_SINCE_KEY, FirstRunStatus, friendlyRunError } from "@/lib/setup/firstRun";
import { notifyFirstMatchesReady } from "@/lib/setup/firstRunNotify";
import { SetupStepLayout, setupGhostButton, setupPrimaryButton } from "./SetupLayout";
import { formatTimeLeftShort, SiteProgress } from "@/lib/setup/firstRunProgress";
import { JobFeed, ScoreBadge, SiteCards, Spinner, providerLabel, useRemainingMs } from "./FirstRunParts";

interface FirstRunScreenProps {
  /** ISO time the user pressed "Find my first jobs". */
  since: string;
  onBroaden: () => void;
}

const POLL_MS = 3000;

/** Quick-batch target when the worker hasn't reported one yet. */
const DEFAULT_BATCH_TARGET = 10;

export function FirstRunScreen({ since: initialSince, onBroaden }: FirstRunScreenProps) {
  const [since, setSince] = useState(initialSince);
  const [status, setStatus] = useState<FirstRunStatus | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const startedFor = useRef<string | null>(null);

  const startRun = useCallback(async (runSince: string) => {
    startedFor.current = runSince;
    setStartError(null);
    try {
      localStorage.setItem(FIRST_RUN_SINCE_KEY, runSince);
    } catch {}
    try {
      const res = await fetch("/api/system/local-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "first-run" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) throw new Error(data?.error);
    } catch (err: any) {
      setStartError(
        /serverless/i.test(err?.message || "")
          ? "This copy of Shortlisted can't search by itself. Your cloud schedule will pick it up."
          : friendlyRunError(err?.message)
      );
    }
  }, []);

  useEffect(() => {
    if (startedFor.current !== since) void startRun(since);
  }, [since, startRun]);

  const finished = status && ["ready", "only_maybe", "no_jobs", "failed"].includes(status.stage);
  const isReady = status?.stage === "ready";
  const scoredCount = status?.scored ?? 0;
  const remainingMs = useRemainingMs(status?.etaAt);

  useEffect(() => {
    if (isReady) notifyFirstMatchesReady(since, scoredCount);
  }, [isReady, since, scoredCount]);

  useEffect(() => {
    if (startError || finished) return;
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/setup/first-run?since=${encodeURIComponent(since)}`, { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (alive && data?.status) setStatus(data.status);
      } catch {
        // keep polling; a missed tick is fine
      }
    };
    void poll();
    const t = setInterval(poll, POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [since, startError, finished]);

  const tryAgain = () => {
    setStatus(null);
    setSince(new Date().toISOString());
  };

  const openDashboard = () => {
    window.location.href = "/";
  };

  const stage = status?.stage ?? "searching";
  const failedReason = startError || (stage === "failed" ? status?.reason : null);

  if (failedReason) {
    return (
      <SetupStepLayout
        title="We couldn't finish the first search"
        description="Your setup is saved. Nothing is lost."
        width="md"
        centered
        footer={
          <>
            <button type="button" onClick={openDashboard} className={setupGhostButton}>
              Go to dashboard
            </button>
            <button type="button" onClick={tryAgain} className={`${setupPrimaryButton} ml-auto`}>
              <RotateCcw className="size-4" /> Try again
            </button>
          </>
        }
      >
        <div className="flex flex-col items-center gap-4 rounded-3xl border border-danger-border bg-danger-soft/50 px-6 py-10 text-center animate-card-enter">
          <span className="flex size-16 items-center justify-center rounded-2xl bg-card text-danger shadow-sm">
            <AlertCircle className="size-8" />
          </span>
          <p className="max-w-md text-sm text-foreground-secondary">{failedReason}</p>
        </div>
      </SetupStepLayout>
    );
  }

  if (stage === "only_maybe" && status) {
    const jobs = status.maybe === 1 ? "1 job" : `${status.maybe} jobs`;
    return (
      <SetupStepLayout
        title={`We found ${jobs} that may fit`}
        description="Nothing fits your whole plan yet. Shortlisted keeps looking through the day."
        width="md"
        centered
        footer={
          <>
            <button type="button" onClick={onBroaden} className={setupGhostButton}>
              Change my plan
            </button>
            <Link href="/jobs/maybe" className={`${setupPrimaryButton} ml-auto`}>
              See {status.maybe === 1 ? "it" : "them"} in Maybe <ArrowRight className="size-4" />
            </Link>
          </>
        }
      >
        <div className="flex flex-col items-center gap-4 rounded-3xl border border-warning-border bg-warning-soft/50 px-6 py-10 text-center animate-card-enter">
          <span className="flex size-16 items-center justify-center rounded-2xl bg-card text-warning shadow-sm">
            <CircleHelp className="size-8" aria-hidden />
          </span>
          <p className="max-w-md text-sm text-foreground-secondary text-pretty">
            These may break one of your limits, or the post doesn&apos;t say. Each one shows why, and you can add it to your list.
          </p>
        </div>
      </SetupStepLayout>
    );
  }

  if (stage === "no_jobs") {
    return (
      <SetupStepLayout
        title="No jobs found for these searches"
        description="Try broader search words, another place, or more ways of working."
        width="md"
        centered
        footer={
          <>
            <button type="button" onClick={openDashboard} className={setupGhostButton}>
              Go to dashboard anyway
            </button>
            <button type="button" onClick={onBroaden} className={`${setupPrimaryButton} ml-auto`}>
              Broaden my searches <ArrowRight className="size-4" />
            </button>
          </>
        }
      >
        <div className="flex flex-col items-center gap-4 rounded-3xl border border-warning-border bg-warning-soft/50 px-6 py-10 text-center animate-card-enter">
          <span className="flex size-16 items-center justify-center rounded-2xl bg-card text-warning shadow-sm">
            <SearchX className="size-8" />
          </span>
          <p className="max-w-md text-sm text-foreground-secondary">
            New jobs come in every day, so a small change to your plan usually helps. You can also try again later.
          </p>
        </div>
      </SetupStepLayout>
    );
  }

  if (stage === "ready" && status) {
    const more = Math.max(0, status.found - status.topMatches.length);
    return (
      <SetupStepLayout
        title="Your first matches are ready"
        description={status.stillWorking ? "We're still searching in the background." : "All done for now."}
        width="md"
        centered
        footer={
          <button type="button" onClick={openDashboard} className={`${setupPrimaryButton} ml-auto`}>
            Open dashboard <ArrowRight className="size-4" />
          </button>
        }
      >
        <div className="relative overflow-hidden rounded-3xl border border-hero-emerald-border bg-linear-to-br from-hero-emerald-start via-hero-emerald-mid to-hero-emerald-end px-5 py-7 sm:px-6 animate-card-enter">
          <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-success/15 blur-3xl" aria-hidden />
          <span className="relative mx-auto flex size-14 items-center justify-center rounded-2xl bg-success text-success-foreground shadow-md animate-pop-in">
            <PartyPopper className="size-7" />
          </span>
          {status.topMatches.length > 0 ? (
            <ul className="relative mt-6 space-y-2.5">
              {status.topMatches.map((job) => (
                <li key={job.job_id}>
                  <Link
                    href={`/jobs/${encodeURIComponent(job.job_id)}`}
                    className="flex items-center gap-3 rounded-2xl bg-card/85 p-3.5 shadow-xs transition-colors hover:bg-card"
                  >
                    <ScoreBadge score={job.total_score as number} large />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-foreground">
                        {job.job_title || "Untitled job"}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[job.company, providerLabel(job.provider)].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="relative mt-6 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-card/80 p-4 text-center shadow-xs">
                <p className="text-3xl font-bold tabular-nums text-foreground">{status.found}</p>
                <p className="text-xs text-muted-foreground">{status.found === 1 ? "job found" : "jobs found"}</p>
              </div>
              <div className="rounded-2xl bg-card/80 p-4 text-center shadow-xs">
                <p className="text-3xl font-bold tabular-nums text-foreground">{status.scored}</p>
                <p className="text-xs text-muted-foreground">scored so far</p>
              </div>
            </div>
          )}
          {status.topMatches.length > 0 && more > 0 && (
            <p className="relative mt-4 text-center text-sm text-foreground-secondary">
              {more} more {more === 1 ? "job" : "jobs"} on your dashboard
              {status.stillWorking ? ", and more on the way." : "."}
            </p>
          )}
        </div>
      </SetupStepLayout>
    );
  }

  const found = status?.found ?? 0;
  const scored = status?.scored ?? 0;
  const target = status?.batchTarget ?? DEFAULT_BATCH_TARGET;
  const sites = status?.sites ?? [];
  const jobs = status?.jobs ?? [];
  const lookingFurther = Boolean(status?.lookingFurther);
  const checked = status?.checked ?? null;
  const done = checked === null ? (Math.min(found, target) + Math.min(scored, target)) / 2 : Math.min(checked, target);
  const pct = Math.max(4, Math.min(95, Math.round((done / target) * 100)));
  const activity = describeActivity(status, sites, lookingFurther);
  const timeTile = lookingFurther ? "A while" : remainingMs === null ? (checked === null ? "Working it out" : "A few minutes") : formatTimeLeftShort(remainingMs);

  return (
    <SetupStepLayout
      title="Finding your first jobs"
      description="You can leave this page. We'll keep going and show your matches on the dashboard."
      width="lg"
      footer={
        <button type="button" onClick={openDashboard} className={`${setupGhostButton} ml-auto`}>
          Open the dashboard, keep searching
        </button>
      }
    >
      <div className="space-y-8 pb-2">
        {/* What's happening now */}
        <section className="relative overflow-hidden rounded-3xl border border-border/70 bg-linear-to-br from-hero-primary-start via-hero-primary-mid to-hero-primary-end p-5 sm:p-7">
          <div className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-primary/10 blur-3xl" aria-hidden />
          <div className="relative flex items-start gap-4">
            <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-primary shadow-sm">
              <span className="absolute inset-0 rounded-2xl ring-2 ring-primary/30 motion-safe:animate-ping" aria-hidden />
              <Spinner className="size-5" />
            </span>
            <div className="min-w-0 flex-1" role="status">
              <p className="text-lg font-semibold leading-snug text-foreground text-balance">{activity.title}</p>
              <p className="mt-1 text-sm text-muted-foreground text-pretty">{activity.detail}</p>
            </div>
          </div>

          <div className="relative mt-6 space-y-2">
            <progress className="setup-progress" max={100} value={pct} aria-label="Progress of the first search" />
          </div>

          <dl className="relative mt-5 grid grid-cols-3 gap-2 sm:gap-3">
            {checked === null ? (
              <>
                <StatTile label="Jobs found" value={String(found)} hint={found < target ? `aiming for ${target}` : undefined} />
                <StatTile label="Scored" value={String(scored)} hint={status?.scoringError ? "paused" : undefined} />
              </>
            ) : (
              <>
                <StatTile label="Checked" value={String(checked)} hint={checked < target ? `up to ${target}` : undefined} />
                <StatTile label="Good matches" value={String(found)} hint={status?.scoringError ? "paused" : undefined} />
              </>
            )}
            <StatTile label="Time left" value={timeTile} />
          </dl>

          {status?.scoringError && (
            <p className="relative mt-4 flex items-start gap-2 rounded-xl bg-warning-soft px-3.5 py-2.5 text-sm text-warning-soft-foreground text-pretty">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {status.scoringError}
            </p>
          )}
        </section>

        {/* Each job site */}
        {sites.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-foreground">Job sites</h2>
            <SiteCards sites={sites} />
          </section>
        )}

        {/* Jobs as they come in */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-foreground">{checked === null ? "Jobs found so far" : "Good matches so far"}</h2>
            {jobs.length > 0 && (
              <span className="rounded-full bg-surface-raised px-2.5 py-0.5 text-xs font-semibold tabular-nums text-foreground-secondary">
                {found}
              </span>
            )}
          </div>
          <div className="rounded-2xl border border-border/70 bg-card p-2 sm:p-3">
            <JobFeed jobs={jobs} scoringOff={Boolean(status?.scoringError)} />
          </div>
        </section>
      </div>
    </SetupStepLayout>
  );
}

function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl bg-card/80 px-3 py-3 shadow-xs backdrop-blur-sm sm:px-4">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-xl font-bold tabular-nums text-foreground sm:text-2xl">{value}</dd>
      {hint && <dd className="text-[11px] text-subtle-foreground">{hint}</dd>}
    </div>
  );
}

/** The one-line headline for what the search is doing right now. */
function describeActivity(
  status: FirstRunStatus | null,
  sites: SiteProgress[],
  lookingFurther: boolean
): { title: string; detail: string } {
  if (lookingFurther) {
    return {
      title: "Looking further on every site",
      detail: "The quick search found nothing new, so we're searching wider. This can take a while.",
    };
  }
  if (status?.stage === "scoring") {
    return { title: "Checking jobs", detail: "Comparing each one with your resume and plan." };
  }
  const searching = sites.filter((s) => s.state === "searching");
  if (searching.length === 1) {
    return { title: `Searching ${searching[0].label}`, detail: searching[0].detail || "Looking for jobs that fit you." };
  }
  if (searching.length > 1) {
    return {
      title: `Searching ${searching.length} job sites at once`,
      detail: `${searching.map((s) => s.label).join(", ")}. New jobs are checked as soon as they're found.`,
    };
  }
  if (sites.length > 0 && sites.every((s) => s.state !== "queued")) {
    return { title: "Finishing up", detail: "Checking the last jobs." };
  }
  return { title: "Getting started", detail: "Opening the job sites you picked." };
}
