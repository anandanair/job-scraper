import Link from "next/link";
import { RefreshCw } from "lucide-react";

function relativeTime(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

export default function AnalyticsHeader({
  lastScrapedAt,
  greeting,
}: {
  lastScrapedAt: string | null;
  greeting: string;
}) {
  const now = new Date();
  const stale =
    !lastScrapedAt || (now.getTime() - new Date(lastScrapedAt).getTime()) / 3_600_000 >= 24;

  return (
    <header className="flex shrink-0 flex-col gap-3 pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Analytics</h1>
        <p className="mt-1 text-sm text-muted-foreground">{greeting}</p>
      </div>

      {stale ? (
        <div className="inline-flex items-center gap-2 self-start rounded-full border border-warning-border/70 bg-warning-soft/60 py-1 pl-3 pr-1 text-xs text-warning-soft-foreground sm:self-auto">
          <RefreshCw className="size-3.5 shrink-0 text-warning" />
          {lastScrapedAt
            ? `Job list updated ${relativeTime(lastScrapedAt, now)}`
            : "No job search has run yet"}
          <Link
            href="/settings?tab=schedule"
            className="inline-flex h-6 items-center rounded-full bg-card px-2.5 font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised"
          >
            Find new jobs
          </Link>
        </div>
      ) : (
        <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-border/70 bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground sm:self-auto">
          <span className="size-1.5 rounded-full bg-success" aria-hidden />
          Job list updated {relativeTime(lastScrapedAt!, now)}
        </span>
      )}
    </header>
  );
}
