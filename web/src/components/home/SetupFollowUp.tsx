"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { FileText, Loader2, X } from "lucide-react";
import {
  BANNER_MAX_AGE_MS,
  FIRST_RUN_SINCE_KEY,
  FirstRunStatus,
  RESUME_REVIEW_PENDING_KEY,
  shouldShowFirstRunBanner,
} from "@/lib/setup/firstRun";
import { notifyFirstMatchesReady } from "@/lib/setup/firstRunNotify";
import { SiteChips, useTimeLeft } from "@/components/setup/FirstRunParts";

const POLL_MS = 10_000;

// localStorage values read without a setState-in-effect (server render sees null).
const noopSubscribe = () => () => {};
function useStoredValue(read: () => string | null): string | null {
  return useSyncExternalStore(noopSubscribe, read, () => null);
}
const readReviewFlag = () => {
  try {
    return localStorage.getItem(RESUME_REVIEW_PENDING_KEY);
  } catch {
    return null;
  }
};

function readSince(): string | null {
  try {
    const since = localStorage.getItem(FIRST_RUN_SINCE_KEY);
    if (!since) return null;
    if (Date.now() - new Date(since).getTime() > BANNER_MAX_AGE_MS) {
      localStorage.removeItem(FIRST_RUN_SINCE_KEY);
      return null;
    }
    return since;
  } catch {
    return null;
  }
}

/** Follows the first run after setup until it finishes (or 2 hours pass). */
function useFirstRun(): { active: boolean; status: FirstRunStatus | null; since: string | null } {
  const since = useStoredValue(readSince);
  const [status, setStatus] = useState<FirstRunStatus | null>(null);
  const [finished, setFinished] = useState(false);
  const active = Boolean(since) && !finished;

  useEffect(() => {
    if (!since) return;
    let alive = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    const poll = async () => {
      try {
        const res = await fetch(`/api/setup/first-run?since=${encodeURIComponent(since)}`, { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (!alive || !data?.status) return;
        const next: FirstRunStatus = data.status;
        setStatus(next);
        if (next.stage === "ready") notifyFirstMatchesReady(since, next.scored);
        if (!shouldShowFirstRunBanner(since, Date.now(), next)) {
          setFinished(true);
          if (timer) clearInterval(timer);
          try {
            localStorage.removeItem(FIRST_RUN_SINCE_KEY);
          } catch {}
        }
      } catch {}
    };
    void poll();
    timer = setInterval(poll, POLL_MS);
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [since]);

  return { active, status, since };
}

export function FirstRunBanner() {
  const { active, status } = useFirstRun();
  const timeLeft = useTimeLeft(status?.stage === "searching" || status?.stage === "scoring" ? status.etaAt : null);
  if (!active) return null;

  const text =
    !status || status.stage === "searching"
      ? status?.lookingFurther
        ? "Looking further for jobs…"
        : status && status.found > 0
        ? `Found ${status.found} ${status.found === 1 ? "job" : "jobs"} so far, ${status.scored} scored.`
        : "Looking for your first jobs…"
      : status.stage === "scoring"
      ? `Found ${status.found} jobs. Scoring them against your resume…`
      : `Scored ${status.scored} of ${status.found} jobs so far. Still working on the rest…`;

  return (
    <div
      className="mb-3 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl border border-primary-border/70 bg-primary-soft/60 px-4 py-2 text-xs text-primary-soft-foreground"
      role="status"
    >
      <span className="flex items-center gap-2">
        <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />
        <span>
          {text}
          {timeLeft ? ` ${timeLeft}.` : ""} New jobs show up here when you refresh.
        </span>
      </span>
      {status && status.sites.length > 0 && (status.stage === "searching" || status.stage === "scoring") && (
        <SiteChips sites={status.sites} />
      )}
    </div>
  );
}

/** Hides its children (the "no job search has run yet" banner) while the first run is going. */
export function HideDuringFirstRun({ children }: { children: React.ReactNode }) {
  const hidden = Boolean(useStoredValue(readSince));
  return hidden ? null : <>{children}</>;
}

/** Shown when the user chose "Fix later in Resume Studio" during setup. */
export function ResumeReviewCard() {
  const flag = useStoredValue(readReviewFlag);
  const [dismissed, setDismissed] = useState(false);

  if (flag !== "1" || dismissed) return null;

  const dismiss = () => {
    try {
      localStorage.removeItem(RESUME_REVIEW_PENDING_KEY);
    } catch {}
    setDismissed(true);
  };

  return (
    <div className="mb-3 flex shrink-0 items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card px-4 py-2.5 shadow-xs">
      <span className="flex items-center gap-2.5 text-xs text-foreground-secondary">
        <FileText className="size-4 shrink-0 text-primary" />
        Check that we read your resume right. Better details mean better scores.
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <Link
          href="/resume-studio"
          onClick={dismiss}
          className="inline-flex h-7 items-center rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Check my resume
        </Link>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </span>
    </div>
  );
}
