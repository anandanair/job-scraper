"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";

export default function RefreshButton({
  currentPage,
}: {
  currentPage: number;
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

  return (
    <button
      type="button"
      onClick={handleRefresh}
      disabled={isRefreshing}
      className={`inline-flex items-center gap-1.5 px-3 py-2 border rounded-lg text-xs sm:text-sm font-medium transition-colors shadow-2xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-inverse disabled:opacity-60 ${
        hasUpdates
          ? "border-success/50 bg-success-soft text-success-soft-foreground hover:bg-success/12"
          : "border-border/90 text-foreground-secondary bg-card hover:bg-muted hover:border-border-strong"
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
