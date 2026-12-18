"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Loader2, PartyPopper, RotateCcw, SearchX } from "lucide-react";
import { FIRST_RUN_SINCE_KEY, FirstRunStatus, friendlyRunError } from "@/lib/setup/firstRun";
import { notifyFirstMatchesReady } from "@/lib/setup/firstRunNotify";
import { SetupStepLayout, setupGhostButton, setupPrimaryButton } from "./SetupLayout";
import { JobFeed, ScoreBadge, SiteList, providerLabel, useTimeLeft } from "./FirstRunParts";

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
          ? "This copy of JobTrack can't search by itself. Your cloud schedule will pick it up."
          : friendlyRunError(err?.message)
      );
    }
  }, []);

  useEffect(() => {
    if (startedFor.current !== since) void startRun(since);
  }, [since, startRun]);

  const finished = status && (status.stage === "ready" || status.stage === "no_jobs" || status.stage === "failed");
  const isReady = status?.stage === "ready";
  const scoredCount = status?.scored ?? 0;
  const timeLeft = useTimeLeft(status?.etaAt);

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

  if (stage === "no_jobs") {
    return (
      <SetupStepLayout
        title="No jobs found for these searches"
        description="Try broader job titles, another place, or more ways of working."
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
            Job sites change every day, so a small tweak usually helps. You can also try again later.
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
  const pct = Math.max(
    4,
    Math.min(95, Math.round(((Math.min(found, target) + Math.min(scored, target)) / (2 * target)) * 100))
  );
  const countLine =
    found === 0
      ? "Looking for jobs"
      : `${found} ${found === 1 ? "job" : "jobs"} found · ${scored} scored`;

  return (
    <SetupStepLayout
      title="Finding your first jobs"
      description={
        lookingFurther
          ? "The quick search found nothing new, so we're looking further on every site. This can take a while. You can leave this page; we'll keep going."
          : "You can leave this page. We'll keep going and show your matches on the dashboard."
      }
      width="lg"
      centered
      footer={
        <button type="button" onClick={openDashboard} className={`${setupGhostButton} ml-auto`}>
          Open the dashboard, keep searching
        </button>
      }
    >
      <div className="space-y-5 rounded-3xl border border-border/70 bg-linear-to-b from-hero-primary-start to-card p-5 sm:p-7">
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-semibold text-foreground" aria-live="polite">
              {countLine}
            </span>
            {timeLeft && !lookingFurther && (
              <span className="text-sm font-medium tabular-nums text-muted-foreground">{timeLeft}</span>
            )}
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all duration-700 ease-out" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
          <div>
            {sites.length > 0 ? (
              <SiteList sites={sites} />
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-primary" /> Searching the sites you picked
              </p>
            )}
            {status?.scoringError && (
              <p className="mt-4 rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground">
                {status.scoringError}
              </p>
            )}
          </div>
          <div className="max-h-80 min-h-40 overflow-y-auto rounded-2xl border border-border/60 bg-card/80 px-4">
            <JobFeed jobs={jobs} scoringOff={Boolean(status?.scoringError)} />
          </div>
        </div>
      </div>
    </SetupStepLayout>
  );
}
