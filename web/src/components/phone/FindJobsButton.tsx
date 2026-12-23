"use client";

import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { useLiveActivity } from "@/components/activity/LiveActivity";

/** Phones: start a job search with the saved settings and follow it live. */
export default function FindJobsButton({ className = "", quiet = false }: { className?: string; quiet?: boolean }) {
  const { activity, searching, setOpen } = useLiveActivity();
  const [starting, setStarting] = useState(false);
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
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-base font-semibold disabled:opacity-60 ${
        quiet ? "border border-border bg-card text-foreground active:bg-muted" : "bg-primary text-primary-foreground active:bg-primary/90"
      } ${className}`}
    >
      {starting || running ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Search className="size-5" aria-hidden />}
      {running ? "See progress" : "Find new jobs"}
    </button>
  );
}
