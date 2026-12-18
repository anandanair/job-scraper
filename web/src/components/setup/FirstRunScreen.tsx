"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, Check, Loader2, PartyPopper, RotateCcw, SearchX } from "lucide-react";
import { FIRST_RUN_SINCE_KEY, FirstRunStatus, friendlyRunError } from "@/lib/setup/firstRun";
import { SetupStepLayout, setupGhostButton, setupPrimaryButton } from "./SetupLayout";

interface FirstRunScreenProps {
  /** ISO time the user pressed "Find my first jobs". */
  since: string;
  onBroaden: () => void;
}

const POLL_MS = 3000;

type StepState = "waiting" | "active" | "done";

function StepRow({ state, label, detail }: { state: StepState; label: string; detail?: string }) {
  return (
    <li className="flex items-center gap-4">
      <span
        className={`flex size-10 shrink-0 items-center justify-center rounded-xl transition-all duration-500 ${
          state === "done"
            ? "bg-success text-success-foreground shadow-sm"
            : state === "active"
            ? "bg-primary-soft text-primary ring-2 ring-primary/40"
            : "bg-muted text-subtle-foreground"
        }`}
      >
        {state === "done" ? (
          <Check className="size-5" strokeWidth={2.5} />
        ) : state === "active" ? (
          <Loader2 className="size-5 animate-spin" />
        ) : (
          <span className="size-2 rounded-full bg-current" />
        )}
      </span>
      <span className="min-w-0">
        <span className={`block text-base font-semibold ${state === "waiting" ? "text-muted-foreground" : "text-foreground"}`}>
          {label}
        </span>
        {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
      </span>
    </li>
  );
}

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
    return (
      <SetupStepLayout
        title="Your first matches are ready"
        description={status.stillWorking ? "We'll keep working on the rest in the background." : "All done for now."}
        width="md"
        centered
        footer={
          <button type="button" onClick={openDashboard} className={`${setupPrimaryButton} ml-auto`}>
            Open dashboard <ArrowRight className="size-4" />
          </button>
        }
      >
        <div className="relative overflow-hidden rounded-3xl border border-hero-emerald-border bg-linear-to-br from-hero-emerald-start via-hero-emerald-mid to-hero-emerald-end px-6 py-10 text-center animate-card-enter">
          <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-success/15 blur-3xl" aria-hidden />
          <span className="relative mx-auto flex size-16 items-center justify-center rounded-2xl bg-success text-success-foreground shadow-md animate-pop-in">
            <PartyPopper className="size-8" />
          </span>
          <div className="relative mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-card/80 p-4 shadow-xs">
              <p className="text-3xl font-bold tabular-nums text-foreground">{status.found}</p>
              <p className="text-xs text-muted-foreground">{status.found === 1 ? "job found" : "jobs found"}</p>
            </div>
            <div className="rounded-2xl bg-card/80 p-4 shadow-xs">
              <p className="text-3xl font-bold tabular-nums text-foreground">{status.scored}</p>
              <p className="text-xs text-muted-foreground">scored so far</p>
            </div>
          </div>
        </div>
      </SetupStepLayout>
    );
  }

  const found = status?.found ?? 0;
  const scored = status?.scored ?? 0;
  const target = status?.scoreTarget ?? 5;
  const pct =
    stage === "searching" ? 20 : Math.min(95, 45 + Math.round((Math.min(scored, target) / Math.max(1, target)) * 50));

  return (
    <SetupStepLayout
      title="Finding your first jobs"
      description="This usually takes a few minutes. You can keep this open."
      width="md"
      centered
      footer={
        <button type="button" onClick={openDashboard} className={`${setupGhostButton} ml-auto`}>
          Skip and open the dashboard
        </button>
      }
    >
      <div className="space-y-6 rounded-3xl border border-border/70 bg-linear-to-b from-hero-primary-start to-card p-6 sm:p-8">
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all duration-700 ease-out" style={{ width: `${pct}%` }} />
        </div>
        <ol className="space-y-5" aria-live="polite">
          <StepRow
            state={stage === "searching" ? "active" : "done"}
            label="Searching job sites"
            detail={stage === "searching" ? "Looking through LinkedIn and the other sites you picked" : undefined}
          />
          <StepRow
            state={stage === "searching" ? "waiting" : "done"}
            label={stage === "searching" ? "Collecting jobs" : `Found ${found} ${found === 1 ? "job" : "jobs"}`}
          />
          <StepRow
            state={stage === "scoring" ? "active" : "waiting"}
            label="Scoring them against your resume"
            detail={stage === "scoring" ? `${Math.min(scored, target)} of ${target} done` : undefined}
          />
        </ol>
      </div>
    </SetupStepLayout>
  );
}
