"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/** Goes back, or to `fallback` when this is the first page opened. */
export function useGoBack(fallback: string) {
  const router = useRouter();
  return () => {
    if (window.history.length > 1) router.back();
    else router.replace(fallback);
  };
}

/** Top bar of a full-screen phone page: Back, what this is, and an optional action. */
export default function PhoneHeader({
  title,
  subtitle,
  onBack,
  action,
  className = "",
}: {
  title: string;
  subtitle?: string | null;
  onBack: () => void;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={`shrink-0 border-b border-border/70 bg-background pt-(--safe-top) ${className}`}>
      <div className="flex min-h-14 items-center gap-1 px-1.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-foreground active:bg-muted"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold text-foreground">{title}</h1>
          {subtitle && <p className="truncate text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </div>
    </header>
  );
}

/** Bar with the page's main buttons, fixed at the bottom of a full-screen phone page. */
export function PhoneActionBar({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`shrink-0 border-t border-border/70 bg-background px-4 pt-3 pb-[calc(var(--safe-bottom)+0.75rem)] ${className}`}
    >
      {children}
    </div>
  );
}

const button =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full px-5 text-base font-semibold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer";
export const phonePrimary = `${button} bg-primary text-primary-foreground active:bg-primary/90`;
export const phoneSecondary = `${button} border border-border bg-card text-foreground active:bg-muted`;
