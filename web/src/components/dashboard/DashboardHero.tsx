import Link from "next/link";
import { RefreshCw } from "lucide-react";

interface DashboardHeroProps {
  lastScrapedAt: string | null;
}

function getRelativeTime(iso: string, now: Date): string {
  const then = new Date(iso);
  const diffMs = now.getTime() - then.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w ago`;
}

export default function DashboardHero({ lastScrapedAt }: DashboardHeroProps) {
  const now = new Date();

  const hoursSinceScrape = lastScrapedAt
    ? (now.getTime() - new Date(lastScrapedAt).getTime()) / (1000 * 60 * 60)
    : Infinity;
  const isStale = hoursSinceScrape >= 24;

  return (
    <section className="mb-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Analytics
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Overview of your job search, top matches, and recent applications
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {lastScrapedAt ? (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                isStale
                  ? "bg-warning-soft text-warning-soft-foreground border border-warning-border/80 shadow-2xs"
                  : "bg-surface-raised text-muted-foreground"
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isStale ? "text-warning" : ""}`} />
              <span>
                {isStale
                  ? `Last scraped ${getRelativeTime(lastScrapedAt, now)}`
                  : `Feed updated ${getRelativeTime(lastScrapedAt, now)}`}
              </span>
              {isStale && (
                <Link
                  href="/settings?tab=cloud"
                  className="ml-1 font-bold underline hover:no-underline text-warning-soft-foreground"
                  title="Open Cloud Workflows to run scraper locally or inspect execution"
                >
                  Run Now
                </Link>
              )}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft text-warning-soft-foreground border border-warning-border/80 px-3 py-1.5 text-xs font-medium shadow-2xs">
              <RefreshCw className="h-3.5 w-3.5 text-warning" />
              <span>No scrapes recorded</span>
              <Link
                href="/settings?tab=cloud"
                className="ml-1 font-bold underline hover:no-underline text-warning-soft-foreground"
              >
                Run Now
              </Link>
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
