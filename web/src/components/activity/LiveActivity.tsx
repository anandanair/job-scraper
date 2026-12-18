"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, ArrowRight, Check, CircleSlash, Sparkles } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Activity, ActivityStep } from "@/lib/activity/activity";
import type { ActivityItem } from "@/lib/activity/stepProgress";
import { formatTimeLeft, formatTimeLeftShort, SiteProgress } from "@/lib/setup/firstRunProgress";
import { ScoreBadge, SiteCards, Spinner, useRemainingMs } from "@/components/setup/FirstRunParts";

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
// Plain-language descriptions
// ---------------------------------------------------------------------------------------------

function itemName(item: ActivityItem | null | undefined): string | null {
  if (!item) return null;
  const title = item.title ? `"${item.title}"` : "a job";
  return item.company ? `${title} at ${item.company}` : title;
}

function searchingDetail(sites: SiteProgress[] | undefined): string | null {
  const active = (sites || []).filter((s) => s.state === "searching");
  if (active.length === 1) return `${active[0].label}: ${active[0].detail || "searching"}`;
  if (active.length > 1) return `Searching ${active.map((s) => s.label).join(", ")} at once.`;
  return null;
}

/** One sentence about what a step is doing now (or what it did). */
function describeStep(step: ActivityStep): string {
  const p = step.progress;
  if (step.status === "failed") return step.reason || "Something went wrong.";
  if (step.status === "stopped") return "Stopped before it finished.";

  if (step.status === "done") {
    const n = p?.done ?? 0;
    switch (step.workflowId) {
      case "first_run":
        return `${step.firstRun?.saved ?? 0} jobs found, ${step.firstRun?.scored ?? 0} scored.`;
      case "scrape_jobs":
        return n === 0 ? "No new jobs this time." : `${n} new ${n === 1 ? "job" : "jobs"} found.`;
      case "score_jobs":
        return `${(p?.done ?? 0) - (p?.failed ?? 0)} ${n === 1 ? "job" : "jobs"} scored against your resume.`;
      case "customize_resumes":
        return `${(p?.done ?? 0) - (p?.failed ?? 0)} tailored ${n === 1 ? "resume" : "resumes"} ready.`;
      case "job_manager":
        return `${n} older ${n === 1 ? "job" : "jobs"} checked.`;
    }
  }

  switch (step.workflowId) {
    case "first_run":
      return searchingDetail(step.firstRun?.sites) || "Scoring the jobs we found against your resume.";
    case "scrape_jobs":
      return searchingDetail(p?.sites) || "Getting ready to search.";
    case "score_jobs":
      return p?.current ? `Reading ${itemName(p.current)}.` : "Checking each new job against your resume.";
    case "customize_resumes":
      return p?.current ? `Writing a resume for ${itemName(p.current)}.` : "Writing resumes for your best matches.";
    case "job_manager":
      return p?.current ? `Checking if ${itemName(p.current)} is still open.` : "Checking which older jobs are still open.";
  }
}

interface Stat {
  label: string;
  value: string;
}

function stepStats(step: ActivityStep, timeLeft: string): Stat[] {
  const p = step.progress;
  const of = (done: number, total: number) => (total > 0 ? `${done} of ${total}` : String(done));
  const time = { label: "Time left", value: timeLeft };
  switch (step.workflowId) {
    case "first_run":
      return [
        { label: "Jobs found", value: String(step.firstRun?.saved ?? 0) },
        { label: "Scored", value: String(step.firstRun?.scored ?? 0) },
        time,
      ];
    case "scrape_jobs": {
      const sites = p?.sites ?? [];
      const finished = sites.filter((s) => s.state !== "queued" && s.state !== "searching").length;
      return [
        { label: "Jobs found", value: String(p?.done ?? 0) },
        { label: "Sites done", value: of(finished, sites.length) },
        time,
      ];
    }
    case "score_jobs":
      return [{ label: "Scored", value: of(p?.done ?? 0, p?.total ?? 0) }, time];
    case "customize_resumes":
      return [{ label: "Resumes", value: of(p?.done ?? 0, p?.total ?? 0) }, time];
    case "job_manager":
      return [
        { label: "Checked", value: of(p?.done ?? 0, p?.total ?? 0) },
        { label: "Closed", value: String(p?.recent.filter((i) => i.note === "Closed").length ?? 0) },
        time,
      ];
  }
}

function stepPercent(step: ActivityStep): number {
  if (step.status !== "running") return 100;
  if (step.firstRun) {
    const t = step.firstRun.target || 10;
    return Math.round(((Math.min(step.firstRun.saved, t) + Math.min(step.firstRun.scored, t)) / (2 * t)) * 100);
  }
  const p = step.progress;
  if (p?.sites?.length) {
    const finished = p.sites.filter((s) => s.state !== "queued" && s.state !== "searching").length;
    return Math.round((finished / p.sites.length) * 100);
  }
  return p && p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
}

// ---------------------------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------------------------

function StepIcon({ status, size = "size-4" }: { status: ActivityStep["status"]; size?: string }) {
  if (status === "running") return <Spinner className={size} />;
  if (status === "done") return <Check aria-hidden className={size} strokeWidth={2.75} />;
  if (status === "failed") return <AlertTriangle aria-hidden className={size} />;
  return <CircleSlash aria-hidden className={size} />;
}

const STEP_TONE: Record<ActivityStep["status"], string> = {
  running: "bg-primary-soft text-primary",
  done: "bg-success text-success-foreground",
  failed: "bg-warning-soft text-warning",
  stopped: "bg-muted text-subtle-foreground",
};

function CurrentStepCard({ step, etaAt }: { step: ActivityStep; etaAt: string | null }) {
  const remainingMs = useRemainingMs(step.status === "running" ? etaAt : null);
  const timeLeft = step.status !== "running" ? "Done" : remainingMs === null ? "Working it out" : formatTimeLeftShort(remainingMs);
  const pct = Math.max(step.status === "running" ? 4 : 0, Math.min(100, stepPercent(step)));
  const stats = stepStats(step, timeLeft);

  return (
    <section className="relative overflow-hidden rounded-3xl border border-border/70 bg-linear-to-br from-hero-primary-start via-hero-primary-mid to-hero-primary-end p-5">
      <div className="pointer-events-none absolute -right-16 -top-20 size-52 rounded-full bg-primary/10 blur-3xl" aria-hidden />
      <div className="relative flex items-start gap-3.5">
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl shadow-sm ${step.status === "running" ? "bg-card text-primary" : STEP_TONE[step.status]}`}>
          <StepIcon status={step.status} size="size-5" />
        </span>
        <div className="min-w-0 flex-1" role="status">
          <p className="text-base font-semibold leading-snug text-foreground text-balance">{step.label}</p>
          <p className="mt-0.5 text-sm text-muted-foreground text-pretty">{describeStep(step)}</p>
        </div>
      </div>
      <progress className="setup-progress relative mt-5" max={100} value={pct} aria-label={`Progress: ${step.label}`} />
      <dl className={`relative mt-4 grid gap-2 ${stats.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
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

function StepsTimeline({ steps }: { steps: ActivityStep[] }) {
  return (
    <ol className="relative space-y-3" aria-label="Steps">
      {steps.map((step, i) => (
        <li key={step.runId} className="relative flex gap-3">
          {i < steps.length - 1 && (
            <span className="absolute left-[15px] top-8 h-[calc(100%-1rem)] w-px bg-border" aria-hidden />
          )}
          <span className={`relative flex size-8 shrink-0 items-center justify-center rounded-xl ${STEP_TONE[step.status]}`}>
            <StepIcon status={step.status} size="size-3.5" />
          </span>
          <span className="min-w-0 flex-1 pt-0.5">
            <span className="block text-sm font-semibold text-foreground">{step.label}</span>
            <span className="block text-xs text-muted-foreground text-pretty">{describeStep(step)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function ItemRow({ item }: { item: ActivityItem }) {
  return (
    <li className="enter-rise flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-muted/60">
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
    </li>
  );
}

function ItemsList({ step }: { step: ActivityStep }) {
  const p = step.progress;
  const items: ActivityItem[] = [...(p?.current ? [p.current] : []), ...(p?.recent ?? [])];
  if (items.length === 0) return null;
  const heading =
    step.workflowId === "scrape_jobs"
      ? "Jobs found"
      : step.workflowId === "score_jobs"
      ? "Scored jobs"
      : step.workflowId === "customize_resumes"
      ? "Tailored resumes"
      : "Jobs checked";
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-foreground">{heading}</h3>
      <ul className="space-y-0.5 rounded-2xl border border-border/70 bg-card p-1.5">
        {items.map((item) => (
          <ItemRow key={`${item.id}-${item.state}`} item={item} />
        ))}
      </ul>
    </section>
  );
}

function LiveActivityPanel() {
  const { activity, open, setOpen } = useLiveActivity();
  const current = activity?.current ?? null;
  const sites = current?.firstRun?.sites ?? current?.progress?.sites ?? [];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="w-full gap-0 data-[side=right]:sm:max-w-md">
        <SheetHeader className="border-b border-border/70 px-5 py-4">
          <SheetTitle className="text-base font-semibold">Live activity</SheetTitle>
          <SheetDescription>What JobTrack is doing in the background.</SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5">
          {!current ? (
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
              <CurrentStepCard step={current} etaAt={activity?.etaAt ?? null} />
              {(activity?.steps.length ?? 0) > 1 && (
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-foreground">This run</h3>
                  <StepsTimeline steps={activity!.steps} />
                </section>
              )}
              {sites.length > 0 && current.status === "running" && (
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">Job sites</h3>
                  <div className="[&_ul]:grid-cols-1">
                    <SiteCards sites={sites} />
                  </div>
                </section>
              )}
              <ItemsList step={current} />
            </>
          )}
        </div>

        <div className="border-t border-border/70 px-5 py-3">
          <Link
            href="/settings?tab=logs"
            onClick={() => setOpen(false)}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            See detailed logs <ArrowRight className="size-3" aria-hidden />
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
        <span className="font-semibold">{current.label}</span>
        <span className="text-primary-soft-foreground/80"> · {describeStep(current)}</span>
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
