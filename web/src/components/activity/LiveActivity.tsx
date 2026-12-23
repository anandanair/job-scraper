"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity as ActivityIcon, ArrowRight, Loader2, Sparkles, Square } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Activity } from "@/lib/activity/activity";
import { formatTimeLeft } from "@/lib/setup/firstRunProgress";
import { useRemainingMs } from "@/components/setup/FirstRunParts";
import { RUN_SHEET_CLASS, RunItems, RunNotes, RunSites, RunStatusCard, RunTimeline } from "./RunParts";

// ---------------------------------------------------------------------------------------------
// State: one poller for the whole app
// ---------------------------------------------------------------------------------------------

const ACTIVE_POLL_MS = 4_000;
const IDLE_POLL_MS = 30_000;

interface LiveActivityContextValue {
  activity: Activity | null;
  /** A job search that can be stopped is running (or just starting). */
  searching: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
}

const LiveActivityContext = createContext<LiveActivityContextValue>({
  activity: null,
  searching: false,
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
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const fast = open || searching || Boolean(activity?.active);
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
        if (alive && data?.activity) {
          setActivity(data.activity);
          setSearching(Boolean(data.searching));
        }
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
    <LiveActivityContext.Provider value={{ activity, searching, open, setOpen }}>
      {children}
      {!onSetup && <LiveActivityPanel />}
    </LiveActivityContext.Provider>
  );
}

// ---------------------------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------------------------

function LiveActivityPanel() {
  const { activity, searching, open, setOpen } = useLiveActivity();
  const current = activity?.current ?? null;
  // Just started, or between finding and scoring: the last report isn't the news.
  const starting = searching && !activity?.active;
  const report = starting ? null : current?.report ?? null;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className={RUN_SHEET_CLASS}>
        <SheetHeader className="border-b border-border/70 px-5 py-4">
          <SheetTitle className="text-base font-semibold">Live activity</SheetTitle>
          <SheetDescription>What Shortlisted is doing in the background.</SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5">
          {starting ? (
            <div className="flex flex-col items-center gap-3 px-4 py-16 text-center" role="status">
              <Loader2 className="size-8 animate-spin text-primary" aria-hidden />
              <p className="text-sm font-semibold text-foreground max-md:text-base">Getting ready</p>
              <p className="max-w-xs text-sm text-muted-foreground text-pretty">
                Finding new jobs and scoring them. You can close this and carry on.
              </p>
            </div>
          ) : !report ? (
            <div className="flex flex-col items-center gap-3 px-4 py-16 text-center">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-surface-raised text-muted-foreground">
                <Sparkles className="size-6" aria-hidden />
              </span>
              <p className="text-sm font-semibold text-foreground">Nothing is running right now</p>
              <p className="max-w-xs text-sm text-muted-foreground text-pretty">
                When Shortlisted finds, scores or tailors jobs, you can follow it here as it happens.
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

        <div className="flex items-center justify-between gap-3 border-t border-border/70 px-5 py-3">
          <Link
            href={current ? `/settings?tab=logs&run=${encodeURIComponent(current.runId)}` : "/settings?tab=logs"}
            onClick={() => setOpen(false)}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground max-md:min-h-11 max-md:text-sm"
          >
            {current ? "Open this run's report" : "See run history"} <ArrowRight className="size-3" aria-hidden />
          </Link>
          {searching && <StopSearchButton />}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Ends the whole job search (finding and scoring). */
function StopSearchButton() {
  const [stopping, setStopping] = useState(false);
  const stop = async () => {
    setStopping(true);
    try {
      const res = await fetch("/api/job-search", { method: "DELETE" });
      // 404: it finished in the meantime, which is fine too.
      if (!res.ok && res.status !== 404) throw new Error();
    } catch {
      setStopping(false);
      toast.error("Couldn't stop the search. Try again.");
    }
  };
  return (
    <button
      type="button"
      onClick={() => void stop()}
      disabled={stopping}
      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-surface-raised disabled:opacity-60 max-md:h-11 max-md:px-5 cursor-pointer"
    >
      {stopping ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Square className="size-3.5 fill-current" aria-hidden />}
      {stopping ? "Stopping" : "Stop"}
    </button>
  );
}

// ---------------------------------------------------------------------------------------------
// Entry point: the navbar pill (shown on every page while something runs)
// ---------------------------------------------------------------------------------------------

/** Small navbar pill while anything runs; opens the panel from any page. */
export function LiveActivityPill() {
  const { activity, setOpen } = useLiveActivity();
  const show = useCallback(() => setOpen(true), [setOpen]);
  const remainingMs = useRemainingMs(activity?.active ? activity.etaAt : null);
  if (!activity?.active || !activity.current) return null;
  const title = activity.current.report.title;
  const timeLeft = remainingMs === null ? null : formatTimeLeft(remainingMs);
  const label = `${title}${timeLeft ? ` · ${timeLeft}` : ""}`;
  // Same footprint as the navbar's icon buttons; the details live in the tooltip and the panel.
  return (
    <button
      type="button"
      onClick={show}
      title={`${label}\n${activity.current.report.headline}\nClick to follow it live.`}
      aria-label={`${label}. Open live activity`}
      className="enter-rise relative inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft/70 text-primary transition-colors hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <span
        aria-hidden
        className="absolute inset-1 rounded-full border-2 border-primary/20 border-t-primary animate-spin motion-reduce:animate-[spin_3s_linear_infinite]"
      />
      <ActivityIcon className="size-3.5" aria-hidden />
    </button>
  );
}
