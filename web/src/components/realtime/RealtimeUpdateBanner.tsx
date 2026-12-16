"use client";

import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import { RefreshCw, X, Sparkles, Flame, FileText } from "lucide-react";

export default function RealtimeUpdateBanner() {
  const {
    hasUpdates,
    pendingMessage,
    pendingType,
    isRefreshing,
    triggerRefresh,
    dismiss,
  } = useRealtimeJobs();

  if (!hasUpdates) return null;

  const renderIcon = () => {
    switch (pendingType) {
      case "scored":
        return <Flame size={14} className="text-amber-500 shrink-0" />;
      case "customized":
        return <FileText size={14} className="text-purple-500 shrink-0" />;
      case "new_jobs":
      default:
        return <Sparkles size={14} className="text-indigo-500 shrink-0" />;
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-40 pointer-events-auto animate-[var(--animate-slide-up)]">
      <div className="flex items-center gap-2.5 rounded-xl border border-zinc-200/90 bg-white/95 px-3.5 py-2 text-xs text-zinc-700 shadow-lg backdrop-blur-md">
        <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
        {renderIcon()}

        <span className="max-w-[240px] truncate font-medium text-zinc-700">
          {pendingMessage.replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\s]+/u, "")}
        </span>

        <button
          type="button"
          onClick={triggerRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-800 transition-colors hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-60 cursor-pointer"
          title="Refresh to load background updates"
        >
          <RefreshCw
            size={11}
            className={isRefreshing ? "animate-spin" : ""}
          />
          <span>{isRefreshing ? "Refreshing" : "Refresh"}</span>
        </button>

        <button
          type="button"
          onClick={dismiss}
          className="rounded-md p-0.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer"
          title="Dismiss"
          aria-label="Dismiss"
        >
          <X size={13} />
        </button>
      </div>
    </div>
  );
}
