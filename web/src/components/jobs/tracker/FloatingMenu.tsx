"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { popoverPanel, useDismiss } from "@/components/shared/surfaces";

/**
 * Button + menu that floats in a fixed layer, so scrolling lists never clip it.
 * Opens below the button, or above when there's no room. Closes on scroll, resize,
 * outside click and Escape.
 */
export default function FloatingMenu({
  trigger,
  triggerClassName,
  triggerLabel,
  title,
  width = 208,
  height = 220,
  disabled,
  children,
}: {
  trigger: ReactNode;
  triggerClassName: string;
  triggerLabel: string;
  title?: string;
  width?: number;
  height?: number;
  disabled?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setPos(null), []);
  const open = pos !== null;
  useDismiss(ref, open, close);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open, close]);

  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (open) return close();
    const rect = e.currentTarget.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - rect.right);
    setPos(
      rect.bottom + height + 8 > window.innerHeight
        ? { position: "fixed", right, bottom: window.innerHeight - rect.top + 6, width }
        : { position: "fixed", right, top: rect.bottom + 6, width }
    );
  };

  return (
    <div ref={ref} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={toggle}
        disabled={disabled}
        aria-expanded={open}
        aria-label={triggerLabel}
        title={title ?? triggerLabel}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {pos && (
        <div
          role="menu"
          style={{ ...pos, animation: "var(--animate-pop-in)" }}
          className={`${popoverPanel} z-50 max-h-[70vh] overflow-y-auto py-1`}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-subtle-foreground">
      {children}
    </p>
  );
}

export function MenuItem({
  onSelect,
  children,
  danger,
}: {
  onSelect: () => void;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-muted cursor-pointer ${
        danger ? "text-danger" : "text-foreground-secondary"
      }`}
    >
      {children}
    </button>
  );
}

export function MenuDivider() {
  return <div className="my-1 h-px bg-border/70" />;
}
