/**
 * Analytics surfaces. Kept free of "use client" so server components get plain strings
 * (same look as components/shared/surfaces.ts: calm cards, pill controls, color as accents).
 */
export const card = "rounded-2xl border border-border/70 bg-card shadow-xs";

export const cardTitle = "text-sm font-semibold text-foreground";

export const cardHint = "text-xs text-muted-foreground";

export const sectionLabel =
  "text-[11px] font-semibold uppercase tracking-wider text-subtle-foreground";

export const pillLink =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

export const primaryPill =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

/** "Tue, Dec 16" for a YYYY-MM-DD key. */
export function formatDayKey(dateKey: string, opts?: { weekday?: boolean }): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: opts?.weekday === false ? undefined : "short",
    month: "short",
    day: "numeric",
  });
}

export function plural(n: number, word: string, many = `${word}s`): string {
  return `${n} ${n === 1 ? word : many}`;
}
