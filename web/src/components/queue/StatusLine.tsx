"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { useLiveActivity } from "@/components/activity/LiveActivity";
import { statusParts, type QueueStatusInfo } from "@/lib/queue/status-text";
import DayReport from "./DayReport";

const REFRESH_MS = 5 * 60_000;

/** "12 promising jobs waiting · 6 good matches today · next check around 3 PM". Opens today's report. */
export default function StatusLine({ className = "" }: { className?: string }) {
  const { activity, searching } = useLiveActivity();
  const running = searching || Boolean(activity?.active);
  const [status, setStatus] = useState<QueueStatusInfo | null>(null);
  const [open, setOpen] = useState(false);

  // Again when a visit starts or ends, because that changes the numbers.
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/queue/status", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => alive && data && setStatus(data.status))
        .catch(() => {}); // the line isn't worth an error message
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [running]);

  if (!status) return null;
  const problem = running ? null : status.problem;
  const parts = statusParts(status, { running });

  return (
    <div className={`flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground max-md:text-sm ${className}`}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="See what was found today"
        className="group inline-flex min-w-0 items-center gap-1.5 rounded-full text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer max-md:min-h-11"
      >
        {problem && <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-hidden />}
        <span className="min-w-0 text-pretty">{parts.join(" · ")}</span>
        <ChevronRight className="size-3.5 shrink-0 text-subtle-foreground group-hover:text-foreground" aria-hidden />
      </button>
      {problem?.href && (
        <Link href={problem.href} className="shrink-0 font-semibold text-primary hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center">
          {problem.kind === "plan" ? "Review it" : "Open AI settings"}
        </Link>
      )}
      <DayReport open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
