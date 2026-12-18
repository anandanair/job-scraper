"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Sparkles } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Activity } from "@/lib/activity/activity";
import { formatTimeLeft } from "@/lib/setup/firstRunProgress";
import { Spinner, useRemainingMs } from "@/components/setup/FirstRunParts";
import { RunItems, RunNotes, RunSites, RunStatusCard, RunTimeline } from "./RunParts";

// ---------------------------------------------------------------------------------------------
// State: one poller for the whole app
// ---------------------------------------------------------------------------------------------

const ACTIVE_POLL_MS = 4_000;
const IDLE_POLL_MS = 30_000;

interface LiveActivityContextValue {
  activity: Activity | null;
  open: boolean;
  setOpen: (open: boolean) => void;
}

const LiveActivityContext = createContext<LiveActivityContextValue>({
  activity: null,
  open: false,
  setOpen: () => {},
});

export function useLiveActivity() {
  return useContext(LiveActivityContext);
}

export function LiveActivityProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const onSetup = pathname?.startsWith("/setup") ?? false;
  const [activity, setActivity] = useState<Activity | null>(null);
  const [open, setOpen] = useState(false);
  const fast = open || Boolean(activity?.active);
  const fastRef = useRef(fast);
  useEffect(() => {
    fastRef.current = fast;
  }, [fast]);

  useEffect(() => {
    // Setup has its own live screen.
    if (onSetup) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      try {
        const res = await fetch("/api/activity", { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (alive && data?.activity) setActivity(data.activity);
      } catch {
        // a missed tick is fine
      }
      if (alive) timer = setTimeout(poll, fastRef.current ? ACTIVE_POLL_MS : IDLE_POLL_MS);
    };
    void poll();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [onSetup, open]);

  return (
    <LiveActivityContext.Provider value={{ activity, open, setOpen }}>
      {children}
      {!onSetup && <LiveActivityPanel />}
    </LiveActivityContext.Provider>
  );
}

// ---------------------------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------------------------

function LiveActivityPanel() {
  const { activity, open, setOpen } = useLiveActivity();
  const current = activity?.current ?? null;
  const report = current?.report ?? null;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="w-full gap-0 data-[side=right]:sm:max-w-md">
        <SheetHeader className="border-b border-border/70 px-5 py-4">
          <SheetTitle className="text-base font-semibold">Live activity</SheetTitle>
          <SheetDescription>What JobTrack is doing in the background.</SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5">
          {!report ? (
            <div className="flex flex-col items-center gap-3 px-4 py-16 text-center">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-surface-raised text-muted-foreground">
                <Sparkles className="size-6" aria-hidden />
              </span>
              <p className="text-sm font-semibold text-foreground">Nothing is running right now</p>
              <p className="max-w-xs text-sm text-muted-foreground text-pretty">
                When JobTrack finds, scores or tailors jobs, you can follow it here as it happens.
              </p>
            </div>
          ) : (
            <>
              <RunStatusCard report={report} />
              {(activity?.steps.length ?? 0) > 1 && (
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-foreground">This run</h3>
                  <RunTimeline steps={activity!.steps.map((s) => s.report)} />
                </section>
              )}
              {report.status === "running" ? <RunSites report={report} /> : <RunNotes notes={report.notes} />}
              <RunItems report={report} initial={12} />
            </>
          )}
        </div>

        <div className="border-t border-border/70 px-5 py-3">
          <Link
            href={current ? `/settings?tab=logs&run=${encodeURIComponent(current.runId)}` : "/settings?tab=logs"}
            onClick={() => setOpen(false)}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {current ? "Open this run's report" : "See run history"} <ArrowRight className="size-3" aria-hidden />
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------
// Entry points: dashboard banner and navbar pill
// ---------------------------------------------------------------------------------------------

/** Dashboard banner while anything runs in the background. */
export function LiveActivityBanner() {
  const { activity, setOpen } = useLiveActivity();
  const remainingMs = useRemainingMs(activity?.active ? activity.etaAt : null);
  const current = activity?.current;
  if (!activity?.active || !current) return null;
  const timeLeft = remainingMs === null ? null : formatTimeLeft(remainingMs);

  return (
    <div
      className="mb-3 flex shrink-0 items-center gap-3 rounded-2xl border border-primary-border/70 bg-primary-soft/60 py-1.5 pl-4 pr-1.5 text-xs text-primary-soft-foreground"
      role="status"
    >
      <Spinner className="size-3.5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-semibold">{current.report.title}</span>
        <span className="text-primary-soft-foreground/80"> · {current.report.headline}</span>
      </span>
      {timeLeft && <span className="hidden shrink-0 tabular-nums sm:inline">{timeLeft}</span>}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-card px-3 font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised"
      >
        See progress <ArrowRight className="size-3" aria-hidden />
      </button>
    </div>
  );
}

/** Small navbar pill while anything runs; opens the panel from any page. */
export function LiveActivityPill() {
  const { activity, setOpen } = useLiveActivity();
  const show = useCallback(() => setOpen(true), [setOpen]);
  if (!activity?.active || !activity.current) return null;
  return (
    <button
      type="button"
      onClick={show}
      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary-border/70 bg-primary-soft/70 px-3 text-xs font-semibold text-primary-soft-foreground transition-colors hover:bg-primary-soft enter-rise"
      aria-label={`${activity.current.label}. Open live activity`}
    >
      <Spinner className="size-3.5 text-primary" />
      <span className="hidden lg:inline">{activity.current.label}</span>
      <span className="lg:hidden">Working</span>
    </button>
  );
}
