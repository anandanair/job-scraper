"use client";

import { useEffect, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Download, Loader2, RefreshCw } from "lucide-react";

/** localStorage key: the newest version whose notes the user has opened. */
export const WHATS_NEW_SEEN_KEY = "jobtrack_whats_new_seen";

/** Records that the notes for this version have been seen. */
export function MarkWhatsNewSeen({ version }: { version: string }) {
  useEffect(() => {
    try {
      localStorage.setItem(WHATS_NEW_SEEN_KEY, version);
    } catch {}
  }, [version]);
  return null;
}

/** Re-checks GitHub for new versions, then tells the user what it found. */
export function CheckForUpdatesButton({ availableCount }: { availableCount: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const checked = searchParams.get("refresh") === "1";

  // After a manual check, report the result once and tidy the URL.
  useEffect(() => {
    if (!checked) return;
    if (availableCount > 0) {
      toast.info(
        availableCount === 1 ? "A new version is ready to install." : `${availableCount} new versions are ready to install.`
      );
    } else {
      toast.success("You're on the latest version.");
    }
    router.replace(pathname, { scroll: false });
  }, [checked, availableCount, pathname, router]);

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(() => router.replace(`${pathname}?refresh=1`, { scroll: false }))}
      className="inline-flex h-9 items-center gap-2 self-start rounded-full border border-border/70 bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-60 sm:self-auto cursor-pointer"
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
      {pending ? "Checking…" : "Check for updates"}
    </button>
  );
}

/** Starts the in-app update (handled by the app's updater). */
export function UpdateNowButton({ version }: { version: string }) {
  return (
    <button
      type="button"
      onClick={() =>
        window.dispatchEvent(
          new CustomEvent("jobtrack:open-update-modal", { detail: { refresh: true } })
        )
      }
      className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 cursor-pointer"
    >
      <Download className="size-4" />
      Update to v{version}
    </button>
  );
}
