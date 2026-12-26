"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Zap } from "lucide-react";
import { toast } from "sonner";

/** Once, for people without a Google key: their main AI sorts jobs now, and there is a free way. */
export default function SorterOffer() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  if (done) return null;

  const keep = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sorter_provider: "main" }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error);
      setDone(true);
      router.refresh();
    } catch (err) {
      toast.error((err instanceof Error && err.message) || "Couldn't save that. Try again.");
    } finally {
      setSaving(false);
    }
  };

  // Keys can't be changed on a phone.
  return (
    <section className="mb-3 flex shrink-0 items-center justify-between gap-4 rounded-2xl border border-border/70 bg-card px-4 py-3 shadow-xs max-md:hidden">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Zap className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-foreground">Sort jobs faster, for free</h2>
          <p className="text-xs text-muted-foreground text-pretty">
            Your main AI sorts every job now, which uses its limit or your money. Google has a free AI made for this. You only need a free key.
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => void keep()}
          disabled={saving}
          className="inline-flex h-9 items-center rounded-full border border-border/70 bg-card px-4 text-xs font-semibold text-foreground-secondary hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
        >
          Keep using my main AI
        </button>
        <Link href="/settings?tab=ai#sorting" className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90">
          Add a free key
        </Link>
      </div>
    </section>
  );
}
