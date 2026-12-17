import Link from "next/link";
import type { ReactNode } from "react";

/** Full-page message (not found, something broke) in the app's calm card style. */
export default function StatusScreen({
  icon,
  title,
  body,
  actions,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-3xl border border-border/70 bg-card p-8 text-center shadow-xs" style={{ animation: "var(--animate-card-enter)" }}>
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">{icon}</span>
        <h1 className="mt-4 text-xl font-bold tracking-tight text-foreground">{title}</h1>
        <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">{body}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {actions ?? (
            <Link
              href="/"
              className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              Go to Home
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
