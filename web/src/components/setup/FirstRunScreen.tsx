"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, Check, Loader2, PartyPopper, RotateCcw, SearchX } from "lucide-react";
import { FIRST_RUN_SINCE_KEY, FirstRunStatus, friendlyRunError } from "@/lib/setup/firstRun";

interface FirstRunScreenProps {
  /** ISO time the user pressed "Find my first jobs". */
  since: string;
  onBroaden: () => void;
}

const POLL_MS = 3000;

type StepState = "waiting" | "active" | "done";

function StepRow({ state, label, detail }: { state: StepState; label: string; detail?: string }) {
  return (
    <li className="flex items-center gap-3">
      <span
        className={`flex size-7 shrink-0 items-center justify-center rounded-full border ${
          state === "done"
            ? "border-success-border bg-success-soft text-success"
            : state === "active"
            ? "border-primary-border bg-primary-soft text-primary"
            : "border-border bg-muted text-subtle-foreground"
        }`}
      >
        {state === "done" ? (
          <Check className="size-4" />
        ) : state === "active" ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <span className="size-1.5 rounded-full bg-current" />
        )}
      </span>
      <span className="min-w-0">
        <span className={`block text-sm font-semibold ${state === "waiting" ? "text-muted-foreground" : "text-foreground"}`}>
          {label}
        </span>
        {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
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
        body: JSON.stringify({ action: "run-now" }),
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
      <div className="mx-auto max-w-lg space-y-5 py-6 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-danger-soft text-danger">
          <AlertCircle className="size-7" />
        </span>
        <div>
          <h2 className="text-xl font-bold text-foreground">We couldn&apos;t finish the first search</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">{failedReason}</p>
        </div>
        <div className="flex flex-col-reverse justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={openDashboard}
            className="rounded-xl border border-border-strong px-5 py-3 text-sm font-semibold text-foreground-secondary hover:bg-muted"
          >
            Go to dashboard
          </button>
          <button
            type="button"
            onClick={tryAgain}
            className="flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90"
          >
            <RotateCcw className="size-4" /> Try again
          </button>
        </div>
      </div>
    );
  }

  if (stage === "no_jobs") {
    return (
      <div className="mx-auto max-w-lg space-y-5 py-6 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-warning-soft text-warning">
          <SearchX className="size-7" />
        </span>
        <div>
          <h2 className="text-xl font-bold text-foreground">No jobs found for these searches</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Try broader job titles, another location, or more ways of working.
          </p>
        </div>
        <div className="flex flex-col-reverse justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={openDashboard}
            className="rounded-xl border border-border-strong px-5 py-3 text-sm font-semibold text-foreground-secondary hover:bg-muted"
          >
            Go to dashboard anyway
          </button>
          <button
            type="button"
            onClick={onBroaden}
            className="flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90"
          >
            Broaden my searches
          </button>
        </div>
      </div>
    );
  }

  if (stage === "ready" && status) {
    return (
      <div className="mx-auto max-w-lg space-y-5 py-6 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-success-soft text-success">
          <PartyPopper className="size-7" />
        </span>
        <div>
          <h2 className="text-xl font-bold text-foreground">Your first matches are ready</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            We found {status.found} {status.found === 1 ? "job" : "jobs"} and scored {status.scored} so far.
            {status.stillWorking && " We'll keep working on the rest in the background."}
          </p>
        </div>
        <button
          type="button"
          onClick={openDashboard}
          className="mx-auto flex items-center justify-center gap-2 rounded-xl bg-primary px-8 py-3 text-sm font-bold text-primary-foreground shadow-md shadow-primary/20 hover:bg-primary/90"
        >
          Open dashboard <ArrowRight className="size-4" />
        </button>
      </div>
    );
  }

  const found = status?.found ?? 0;
  const scored = status?.scored ?? 0;
  const target = status?.scoreTarget ?? 5;

  return (
    <div className="mx-auto max-w-md space-y-6 py-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-foreground">Finding your first jobs</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">This usually takes a few minutes. You can keep this open.</p>
      </div>
      <ol className="space-y-4 rounded-2xl border border-border bg-muted/30 p-5" aria-live="polite">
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
      <p className="text-center text-xs text-muted-foreground">
        <button type="button" onClick={openDashboard} className="underline-offset-2 hover:text-foreground hover:underline">
          Skip and open the dashboard
        </button>
      </p>
    </div>
  );
}
