"use client";

import React, { useEffect, useState } from "react";
import { ChevronRight, Clock, Info } from "lucide-react";
import type { AutomationRun } from "@/types";
import { buildRunReport, formatRunDuration } from "@/lib/activity/runReport";
import { formatTimeLeft } from "@/lib/setup/firstRunProgress";
import { RunIcon, RunPill, TONE_ICON_BG } from "@/components/activity/RunParts";
import { useRemainingMs } from "@/components/setup/FirstRunParts";

function formatTimeAgo(iso: string, now: number): string {
  const diff = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (diff < 60) return "Just now";
  const mins = Math.floor(diff / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

/** Current time, refreshed every 15s (for "7 min ago" and live/dead checks). */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** One run in Run history, in plain words. */
export function RunHistoryRow({ run, onOpen }: { run: AutomationRun; onOpen: () => void }) {
  const now = useNow();
  const report = buildRunReport(run, now);
  const running = report?.status === "running";
  const remainingMs = useRemainingMs(running ? report?.etaAt : null);

  if (!report) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left shadow-xs"
      >
        <span className="text-sm font-semibold text-foreground">{run.workflow_name}</span>
        <span className="ml-auto text-xs text-muted-foreground">{formatTimeAgo(run.started_at, now)}</span>
      </button>
    );
  }

  const timing = running
    ? remainingMs === null
      ? "Working"
      : formatTimeLeft(remainingMs)
    : formatRunDuration(report.durationSeconds);
  const note = report.notes[0];

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`group flex w-full items-start gap-3.5 rounded-2xl border bg-card p-4 text-left shadow-xs transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring ${
        running ? "border-primary-border" : "border-border"
      }`}
    >
      <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl ${TONE_ICON_BG[report.tone]}`}>
        <RunIcon tone={report.tone} />
      </span>

      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-foreground group-hover:text-primary">{report.title}</span>
          <RunPill report={report} />
        </span>
        <span className="block text-[13px] text-muted-foreground text-pretty">{report.headline}</span>
        {note && (
          <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning-soft-foreground">
            <Info className="size-3 shrink-0" aria-hidden />
            <span className="truncate">
              {note}
              {report.notes.length > 1 ? ` +${report.notes.length - 1} more` : ""}
            </span>
          </span>
        )}
      </span>

      <span className="flex shrink-0 flex-col items-end gap-1 text-right">
        <span className="text-xs font-medium text-foreground-secondary">{formatTimeAgo(run.started_at, now)}</span>
        <span className="flex items-center gap-1 text-[11px] text-subtle-foreground">
          {timing && (
            <>
              <Clock className="size-3" aria-hidden />
              <span className="tabular-nums">{timing}</span>
              <span aria-hidden>·</span>
            </>
          )}
          <span>{report.trigger}</span>
        </span>
        <span className="mt-1 inline-flex items-center gap-0.5 text-xs font-semibold text-muted-foreground group-hover:text-primary">
          {running ? "Watch live" : "Open report"}
          <ChevronRight className="size-3.5" aria-hidden />
        </span>
      </span>
    </button>
  );
}
