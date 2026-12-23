"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { compareVersions } from "@/lib/whats-new/version";
import { updatePrefs, useUpdateStatus } from "@/lib/app-update-client";
import { usePairedPhone } from "@/components/phone/usePairedPhone";
import { readDemoCookieInBrowser } from "@/lib/demo/cookie";

/** How recent an updater run must be to count as "just updated" on first visit. */
const RECENT_UPDATE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Tells the user about updates without getting in the way:
 * - one toast per new version (again after "Remind me tomorrow"),
 * - right after Shortlisted was updated (in the app or with update.bat), one
 *   visit to /whats-new to show what changed. Fresh installs skip that.
 */
export default function UpdateNotifier() {
  const pathname = usePathname();
  const router = useRouter();
  const onSetup = pathname?.startsWith("/setup") ?? false;
  // Updates are installed on the computer.
  const onPhone = usePairedPhone();
  const status = useUpdateStatus(!onSetup && !onPhone);
  const handled = useRef(false);

  useEffect(() => {
    if (!status || onSetup || onPhone || handled.current || readDemoCookieInBrowser()) return;
    handled.current = true;

    const current = status.currentVersion;

    // 1. Just updated? Show what's new once.
    const seen = updatePrefs.seenVersion();
    let justUpdated = false;
    if (seen) {
      justUpdated = compareVersions(current, seen) > 0;
    } else {
      const last = status.lastUpdate;
      justUpdated = Boolean(
        last?.ok && Date.now() - new Date(last.at).getTime() < RECENT_UPDATE_MS
      );
      // Fresh install (or never updated): start counting from this version.
      if (!justUpdated) updatePrefs.markSeen(current);
    }
    if (justUpdated) {
      if (!pathname?.startsWith("/whats-new")) router.replace("/whats-new?updated=1");
      return;
    }

    // 2. A newer version is out: one quiet toast.
    const release = status.latestRelease;
    if (
      !status.updateAvailable ||
      !release ||
      pathname?.startsWith("/whats-new") ||
      updatePrefs.isSkipped(release.version) ||
      updatePrefs.isSnoozed() ||
      updatePrefs.wasToasted(release.version)
    ) {
      return;
    }
    updatePrefs.markToasted(release.version);
    toast(`Shortlisted ${release.version} is ready`, {
      id: "app-update-available",
      description: release.title || "See what's new and update in one click.",
      duration: 12000,
      action: { label: "See what's new", onClick: () => router.push("/whats-new") },
    });
  }, [status, onSetup, onPhone, pathname, router]);

  return null;
}
