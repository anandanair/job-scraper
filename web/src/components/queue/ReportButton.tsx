"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ClipboardList } from "lucide-react";
import { useLiveActivity } from "@/components/activity/LiveActivity";
import { iconPill } from "@/components/shared/surfaces";
import { needsUser, PROBLEM_LABELS, type QueueStatusInfo } from "@/lib/queue/status-text";
import DayReport from "./DayReport";

const REFRESH_MS = 5 * 60_000;

const LOOK = {
  /** Next to the other buttons of a page header. */
  button: "inline-flex h-9 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3.5 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer",
  /** A round icon in a row of small controls. */
  icon: iconPill,
  /** Phones: big enough to tap. */
  phone: "relative inline-flex size-11 items-center justify-center rounded-full text-foreground active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
} as const;

/** Opens what was found today. It only says more when something needs the user. */
export default function ReportButton({ look = "button" }: { look?: keyof typeof LOOK }) {
  const { activity, searching } = useLiveActivity();
  const running = searching || Boolean(activity?.active);
  const [status, setStatus] = useState<QueueStatusInfo | null>(null);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  // Again when a visit starts or ends, because that changes the numbers.
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (!button.current?.offsetParent) return; // the phone's or the computer's button, whichever is hidden
      fetch("/api/queue/status", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => alive && data && setStatus(data.status))
        .catch(() => {}); // the report still opens without it
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [running, open]);

  const problem = !running && status?.problem && needsUser(status.problem) ? PROBLEM_LABELS[status.problem.kind] : null;
  const warned = problem && look !== "phone" ? `${LOOK.button} border-warning-border bg-warning-soft text-warning-soft-foreground` : LOOK[look];
  const Icon = problem ? AlertTriangle : ClipboardList;

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={problem ? `${problem}. See what was found today` : "See what was found today"}
        title={problem ? undefined : "See what was found today"}
        className={warned}
      >
        <Icon className={`${look === "phone" ? "size-5" : look === "icon" && !problem ? "size-4" : "size-3.5"} ${problem ? "text-warning" : ""}`} aria-hidden />
        {look !== "phone" && (problem ?? (look === "button" ? "Report" : null))}
      </button>
      <DayReport open={open} onClose={() => setOpen(false)} status={status} running={running} />
    </>
  );
}
