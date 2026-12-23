"use client";

import React, { useSyncExternalStore } from "react";
import { ChevronUp, FlaskConical, LogOut, RotateCcw } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useDemoMode } from "./DemoProvider";

const COLLAPSED_KEY = "shortlisted:demo-banner-collapsed";
const COLLAPSED_EVENT = "shortlisted:demo-banner-collapsed";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeCollapsed(onChange: () => void): () => void {
  window.addEventListener(COLLAPSED_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(COLLAPSED_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function saveCollapsed(value: boolean): void {
  try {
    if (value) localStorage.setItem(COLLAPSED_KEY, "1");
    else localStorage.removeItem(COLLAPSED_KEY);
  } catch {}
  window.dispatchEvent(new Event(COLLAPSED_EVENT));
}

const barButton =
  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 cursor-pointer";

/**
 * Shown on every page while a browser is in demo mode. Collapses to a small pill; hidden
 * entirely in capture mode (?capture=1) so screenshots look like the normal app.
 */
export function DemoBanner() {
  const { isDemo, isCapture, busy, exitDemo, resetDemo } = useDemoMode();
  const confirm = useConfirm();
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
  const setCollapsedSaved = saveCollapsed;

  if (!isDemo || isCapture) return null;

  const onReset = async () => {
    const ok = await confirm({
      title: "Reset the sample data?",
      description: "Everything you changed in the demo goes back to how it started. Your own data isn't affected.",
      confirmLabel: "Reset",
    });
    if (ok) await resetDemo();
  };

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsedSaved(false)}
        className="fixed bottom-[calc(var(--phone-bottom)+1rem)] left-4 z-50 inline-flex items-center gap-1.5 rounded-full border border-info-border bg-info-soft px-3 py-1.5 text-xs font-semibold text-info-soft-foreground shadow-md transition-colors hover:bg-info-soft/80 cursor-pointer"
        aria-label="Demo mode is on. Show the demo bar."
      >
        <FlaskConical className="size-3.5" />
        Demo
      </button>
    );
  }

  return (
    <div
      role="status"
      className="shrink-0 border-b border-info-border bg-info-soft text-info-soft-foreground"
    >
      <div className="container mx-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
          <FlaskConical className="size-3.5" />
          Demo mode
        </span>
        <span className="text-xs">You&apos;re looking at sample data. Your own data is safe and hidden.</span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={onReset} disabled={busy} className={`${barButton} hover:bg-info/10`}>
            <RotateCcw className="size-3.5" />
            Reset sample data
          </button>
          <button
            type="button"
            onClick={exitDemo}
            disabled={busy}
            className={`${barButton} bg-info text-info-foreground hover:bg-info/90`}
          >
            <LogOut className="size-3.5" />
            Exit demo
          </button>
          <button
            type="button"
            onClick={() => setCollapsedSaved(true)}
            className={`${barButton} px-2 hover:bg-info/10`}
            aria-label="Hide the demo bar"
            title="Hide the demo bar"
          >
            <ChevronUp className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
