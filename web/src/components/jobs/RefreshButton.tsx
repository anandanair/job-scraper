"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";

export default function RefreshButton({
  currentPage,
  compact = false,
}: {
  currentPage: number;
  /** Phones: an icon, or a small pill with the count when new jobs are waiting. */
  compact?: boolean;
}) {
  const router = useRouter();
  const [localRefreshing, setLocalRefreshing] = useState(false);
  const { hasUpdates, pendingCount, isRefreshing: realtimeRefreshing, triggerRefresh } = useRealtimeJobs();

  const isRefreshing = localRefreshing || realtimeRefreshing;

  const handleRefresh = async () => {
    if (hasUpdates) {
      await triggerRefresh();
      return;
    }
    setLocalRefreshing(true);
    router.refresh();
    setTimeout(() => {
      setLocalRefreshing(false);
    }, 1000);
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleRefresh}
        disabled={isRefreshing}
        aria-label={hasUpdates ? `Show ${pendingCount} updates` : "Refresh jobs"}
        className={`inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full text-sm font-semibold disabled:opacity-60 ${
          hasUpdates ? "bg-success-soft px-3.5 text-success-soft-foreground" : "text-foreground active:bg-muted"
        }`}
      >
        <RefreshCw className={`size-5 ${isRefreshing ? "animate-spin" : ""}`} aria-hidden />
        {hasUpdates && pendingCount}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleRefresh}
      disabled={isRefreshing}
      className={`inline-flex h-9 items-center gap-1.5 px-3.5 border rounded-full text-xs sm:text-sm font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60 ${
        hasUpdates
          ? "border-success/50 bg-success-soft text-success-soft-foreground hover:bg-success/12"
          : "border-border/70 text-foreground-secondary bg-card hover:bg-surface-raised"
      }`}
      title={hasUpdates ? `${pendingCount} new updates ready` : "Refresh jobs"}
    >
      {hasUpdates ? (
        <span className="relative flex h-2 w-2 mr-0.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-success" />
        </span>
      ) : (
        <RefreshCw
          size={14}
          className={`text-muted-foreground ${isRefreshing ? "animate-spin" : ""}`}
        />
      )}
      <span>
        {isRefreshing
          ? "Refreshing..."
          : hasUpdates
            ? `Update (${pendingCount})`
            : "Refresh"}
      </span>
    </button>
  );
}
