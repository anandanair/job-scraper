"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { Sparkles, Flame, FileText } from "lucide-react";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";

const REALTIME_TOAST_ID = "realtime-updates";

function iconFor(pendingType: string | null) {
  switch (pendingType) {
    case "scored":
      return <Flame className="size-4 text-warning" />;
    case "customized":
      return <FileText className="size-4 text-purple" />;
    case "new_jobs":
    default:
      return <Sparkles className="size-4 text-primary" />;
  }
}

/**
 * Surfaces background job changes (from RealtimeJobsProvider) as one persistent
 * Sonner toast with a Refresh action. Renders nothing itself.
 */
export default function RealtimeUpdateToast() {
  const { hasUpdates, pendingMessage, pendingType, isRefreshing, triggerRefresh, dismiss } =
    useRealtimeJobs();
  // Setup shows its own live progress (including new jobs), so the refresh toast would only repeat it.
  const onSetup = usePathname()?.startsWith("/setup") ?? false;

  useEffect(() => {
    if (!hasUpdates || onSetup) {
      toast.dismiss(REALTIME_TOAST_ID);
      return;
    }

    if (isRefreshing) {
      toast.loading("Refreshing…", { id: REALTIME_TOAST_ID, duration: Infinity, action: undefined });
      return;
    }

    toast(pendingMessage.replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\s]+/u, ""), {
      id: REALTIME_TOAST_ID,
      duration: Infinity,
      icon: iconFor(pendingType),
      action: {
        label: "Refresh",
        onClick: (event) => {
          // Keep the toast open while refreshing; it closes once the provider clears its updates.
          event.preventDefault();
          void triggerRefresh();
        },
      },
      onDismiss: dismiss,
    });
  }, [hasUpdates, onSetup, pendingMessage, pendingType, isRefreshing, triggerRefresh, dismiss]);

  return null;
}
