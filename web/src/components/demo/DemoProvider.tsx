"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { readDemoCookieInBrowser } from "@/lib/demo/cookie";

/** sessionStorage key: hides the demo banner in this tab (for screenshots and recordings). */
const CAPTURE_KEY = "shortlisted:capture";

interface DemoModeContextValue {
  /** This browser is showing the demo workspace. */
  isDemo: boolean;
  /** ?capture=1 was opened in this tab: hide demo chrome so screenshots look like the real app. */
  isCapture: boolean;
  busy: boolean;
  enableDemo: () => Promise<void>;
  exitDemo: () => Promise<void>;
  resetDemo: () => Promise<void>;
}

const DemoModeContext = createContext<DemoModeContextValue>({
  isDemo: false,
  isCapture: false,
  busy: false,
  enableDemo: async () => {},
  exitDemo: async () => {},
  resetDemo: async () => {},
});

async function postDemo(action: "enable" | "disable" | "reset"): Promise<void> {
  const res = await fetch("/api/demo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
  });
  const data = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
  if (!res.ok || data.success === false) throw new Error(data.error || "Something went wrong.");
}

function captureParam(): string | null {
  return new URLSearchParams(window.location.search).get("capture");
}

/** ?capture=1 turns capture mode on for this tab, ?capture=0 off; otherwise the tab remembers. */
function readCaptureInBrowser(): boolean {
  try {
    const param = captureParam();
    if (param === "1") return true;
    if (param === "0") return false;
    return sessionStorage.getItem(CAPTURE_KEY) === "1";
  } catch {
    return false;
  }
}

// The cookie and the capture flag only change with a full page load: nothing to subscribe to.
const noSubscribe = () => () => {};

export function DemoProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const isDemo = useSyncExternalStore(noSubscribe, readDemoCookieInBrowser, () => false);
  const isCapture = useSyncExternalStore(noSubscribe, readCaptureInBrowser, () => false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const param = captureParam();
      if (param === "1") sessionStorage.setItem(CAPTURE_KEY, "1");
      if (param === "0") sessionStorage.removeItem(CAPTURE_KEY);
    } catch {
      // sessionStorage unavailable: capture mode lasts for this page only
    }
  }, []);

  const enableDemo = useCallback(async () => {
    setBusy(true);
    const id = toast.loading("Opening the demo…", { description: "Setting up sample data. This takes a few seconds the first time." });
    try {
      await postDemo("enable");
      toast.success("Demo mode is on", { id, description: "You're looking at sample data. Your own data is untouched." });
      // A full reload, so no page keeps showing data from the other workspace.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a client-side push would keep cached data from the other workspace
      window.location.assign("/");
    } catch (err) {
      toast.error("Couldn't open the demo", { id, description: err instanceof Error ? err.message : String(err) });
      setBusy(false);
    }
  }, []);

  const exitDemo = useCallback(async () => {
    setBusy(true);
    try {
      await postDemo("disable");
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload on purpose (see enableDemo)
      window.location.assign("/");
    } catch (err) {
      toast.error("Couldn't leave the demo", { description: err instanceof Error ? err.message : String(err) });
      setBusy(false);
    }
  }, []);

  const resetDemo = useCallback(async () => {
    setBusy(true);
    const id = toast.loading("Resetting the sample data…");
    try {
      await postDemo("reset");
      toast.success("Sample data reset", { id });
      router.refresh();
    } catch (err) {
      toast.error("Couldn't reset the sample data", { id, description: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }, [router]);

  const value = useMemo(
    () => ({ isDemo, isCapture, busy, enableDemo, exitDemo, resetDemo }),
    [isDemo, isCapture, busy, enableDemo, exitDemo, resetDemo]
  );
  return <DemoModeContext.Provider value={value}>{children}</DemoModeContext.Provider>;
}

export function useDemoMode(): DemoModeContextValue {
  return useContext(DemoModeContext);
}

export const DEMO_DISABLED_HINT = "Not available in demo mode";
