"use client";

import { useEffect, type RefObject } from "react";

/**
 * Shared surface styles (Home, Applied, ...) so pages match the navbar/footer:
 * calm neutral cards, pill-shaped segmented controls, color only as accents.
 */
export const homeCard = "rounded-2xl border border-border/70 bg-card shadow-xs";

/** Rounded track that holds segmented pill buttons (same look as the navbar). */
export const segmentTrack =
  "inline-flex items-center gap-0.5 rounded-full border border-border/70 bg-muted/70 p-0.5";

export function segmentItem(active: boolean) {
  return `inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${
    active
      ? "bg-card text-foreground shadow-sm ring-1 ring-border/60"
      : "text-muted-foreground hover:text-foreground"
  }`;
}

/** Small uppercase section label. */
export const sectionLabel =
  "text-[11px] font-semibold uppercase tracking-wider text-subtle-foreground";

/** Round icon-only button used in headers and action bars. */
export const iconPill =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50";

/** Popover panel surface. */
export const popoverPanel =
  "rounded-2xl border border-border bg-popover text-foreground shadow-xl";

/** Close a popover on outside click or Escape. */
export function useDismiss(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  onClose: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [ref, open, onClose]);
}
