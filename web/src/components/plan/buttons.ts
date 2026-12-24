/** Buttons of the plan screens: 44px on phones, compact on larger screens. */
const base =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60 cursor-pointer md:h-9 md:px-4";

export const primaryButton = `${base} bg-primary text-primary-foreground hover:bg-primary/90`;
export const plainButton = `${base} border border-border bg-card text-foreground hover:bg-muted`;
export const quietButton = `${base} text-muted-foreground hover:bg-muted hover:text-foreground`;
