"use client";

import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { useLiveActivity } from "@/components/activity/LiveActivity";

/** Looks for jobs now and shows it live. `size="sm"` is for the computer. */
export default function FindJobsButton({ className = "", quiet = false, size = "lg" }: { className?: string; quiet?: boolean; size?: "sm" | "lg" }) {
  const { activity, searching, setOpen } = useLiveActivity();
  const [starting, setStarting] = useState(false);
  const icon = size === "sm" ? "size-3.5" : "size-5";
  const running = searching || Boolean(activity?.active);

  const start = async () => {
    if (running) return setOpen(true);
    setStarting(true);
    try {
      const res = await fetch("/api/job-search", { method: "POST" });
      const data = await res.json().catch(() => null);
      // Already busy: show what it's doing instead of an error.
      if (!res.ok && !(res.status === 409 && !data?.demo)) throw new Error(data?.error);
      if (!res.ok) toast(data?.error);
      setOpen(true);
    } catch (err) {
      toast.error((err instanceof Error && err.message) || "Couldn't start the search. Try again.");
    } finally {
      setStarting(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void start()}
      disabled={starting}
      className={`inline-flex items-center justify-center rounded-full font-semibold disabled:opacity-60 cursor-pointer ${size === "sm" ? "h-8 shrink-0 gap-1.5 px-3.5 text-xs" : "h-12 gap-2 px-6 text-base"} ${
        quiet ? "border border-border bg-card text-foreground hover:bg-surface-raised active:bg-muted" : "bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/90"
      } ${className}`}
    >
      {starting || running ? <Loader2 className={`${icon} animate-spin`} aria-hidden /> : <Search className={icon} aria-hidden />}
      {running ? "See progress" : "Find new jobs"}
    </button>
  );
}
