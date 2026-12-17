"use client";

import { useEffect, useState } from "react";

declare global {
  interface Window {
    jobtrackDesktop?: {
      isDesktop: true;
      installUpdate?: (opts?: { version?: string; tag?: string }) => Promise<{
        ok: boolean;
        error?: string;
      }>;
      getSchedulerStatus?: () => Promise<{
        trayEnabled: boolean;
        launchAtLogin: boolean;
      }>;
      setLaunchAtLogin?: (enabled: boolean) => Promise<boolean>;
      runPipelineNow?: () => Promise<{ started: boolean }>;
    };
  }
}

/** Response of GET /api/system/app-update. */
export interface AppUpdateStatusResponse {
  currentVersion: string;
  buildVersion?: string | null;
  installMode: "git" | "archive" | "vercel" | "portable" | "electron";
  hasGit: boolean;
  gitDirty: boolean;
  automationMode?: string | null;
  upstreamUrl: string;
  latestRelease: {
    version: string;
    tag: string;
    name: string;
    /** Headline from the release notes, e.g. "Smarter follow-ups". */
    title?: string | null;
    publishedAt: string | null;
    url: string;
    body: string;
    parsed: {
      highlights: string[];
      fixes: string[];
      migrations: string[];
      other: string[];
    };
  } | null;
  releaseError?: string | null;
  updateAvailable: boolean;
  /** Last run of the updater on this install (from .jobtrack/last-update.log). */
  lastUpdate?: { at: string; ok: boolean } | null;
  forkStatus?: {
    owner: string;
    repo: string;
    defaultBranch: string;
    isBehind: boolean;
    behindBy: number;
    status: "up_to_date" | "behind" | "diverged" | "unknown";
    compareUrl: string;
    forkUrl: string;
  } | null;
}

// ---------------------------------------------------------------------------
// Reminder preferences (per browser)
// ---------------------------------------------------------------------------

const SKIPPED_KEY = "jobtrack_skipped_version";
const SNOOZE_KEY = "jobtrack_update_snooze_until";
const TOASTED_KEY = "jobtrack_update_toasted";
/** Newest installed version whose notes the user has seen on /whats-new. */
export const WHATS_NEW_SEEN_KEY = "jobtrack_whats_new_seen";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}

export const updatePrefs = {
  isSkipped: (version: string) => read(SKIPPED_KEY) === version,
  isSnoozed: () => Number(read(SNOOZE_KEY) || 0) > Date.now(),
  wasToasted: (version: string) => read(TOASTED_KEY) === version,
  markToasted: (version: string) => write(TOASTED_KEY, version),
  skip: (version: string) => {
    write(SKIPPED_KEY, version);
    emitStatus();
  },
  /** Hide the reminder for a day; the toast comes back after that. */
  snooze: () => {
    write(SNOOZE_KEY, String(Date.now() + 24 * 60 * 60 * 1000));
    write(TOASTED_KEY, null);
    emitStatus();
  },
  clear: () => {
    write(SKIPPED_KEY, null);
    write(SNOOZE_KEY, null);
    write(TOASTED_KEY, null);
  },
  seenVersion: () => read(WHATS_NEW_SEEN_KEY),
  markSeen: (version: string) => write(WHATS_NEW_SEEN_KEY, version),
};

// ---------------------------------------------------------------------------
// Shared status (one request per page load, shared by navbar/footer/notifier)
// ---------------------------------------------------------------------------

const STATUS_EVENT = "jobtrack:update-status";
let cached: AppUpdateStatusResponse | null = null;
let inflight: Promise<AppUpdateStatusResponse | null> | null = null;

function emitStatus() {
  window.dispatchEvent(new CustomEvent(STATUS_EVENT, { detail: cached }));
}

export async function loadUpdateStatus(refresh = false): Promise<AppUpdateStatusResponse | null> {
  if (!refresh && cached) return cached;
  if (!refresh && inflight) return inflight;
  inflight = fetch(`/api/system/app-update${refresh ? "?refresh=1" : ""}`, { cache: "no-store" })
    .then((res) => (res.ok ? (res.json() as Promise<AppUpdateStatusResponse>) : null))
    .catch(() => null)
    .then((data) => {
      if (data) cached = data;
      inflight = null;
      emitStatus();
      return data;
    });
  return inflight;
}

/** The latest update status, refreshed whenever any component reloads it. */
export function useUpdateStatus(enabled = true): AppUpdateStatusResponse | null {
  const [status, setStatus] = useState<AppUpdateStatusResponse | null>(cached);
  useEffect(() => {
    if (!enabled) return;
    const onStatus = (e: Event) =>
      setStatus((e as CustomEvent<AppUpdateStatusResponse | null>).detail ?? cached);
    window.addEventListener(STATUS_EVENT, onStatus);
    loadUpdateStatus().then((s) => s && setStatus(s));
    return () => window.removeEventListener(STATUS_EVENT, onStatus);
  }, [enabled]);
  return status;
}

/** True when a newer version exists and the user hasn't skipped it. */
export function hasPendingUpdate(status: AppUpdateStatusResponse | null): boolean {
  const v = status?.latestRelease?.version;
  return Boolean(status?.updateAvailable && v && !updatePrefs.isSkipped(v));
}

// ---------------------------------------------------------------------------
// Running an update
// ---------------------------------------------------------------------------

export type UpdateOutcome =
  | { ok: true }
  | { ok: false; reason: "start-failed" | "not-applied" | "timeout"; message: string };

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Starts the updater and waits for JobTrack to come back on the new version.
 * Success only counts when the restarted server reports the expected version.
 */
export async function runAppUpdate(opts: {
  tag: string;
  version: string;
  stashLocalChanges?: boolean;
  onPhase?: (phase: "starting" | "installing") => void;
}): Promise<UpdateOutcome> {
  const expected = opts.version.replace(/^v/i, "");
  opts.onPhase?.("starting");

  if (typeof window !== "undefined" && window.jobtrackDesktop?.installUpdate) {
    try {
      opts.onPhase?.("installing");
      const res = await window.jobtrackDesktop.installUpdate({
        version: expected,
        tag: opts.tag,
      });
      if (!res?.ok) {
        return {
          ok: false,
          reason: "start-failed",
          message: res?.error || "Desktop update could not start.",
        };
      }
      updatePrefs.clear();
      return { ok: true };
    } catch (err: any) {
      return {
        ok: false,
        reason: "start-failed",
        message: err?.message || "Desktop update failed.",
      };
    }
  }

  try {
    const res = await fetch("/api/system/app-update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetTag: opts.tag, stashLocalChanges: Boolean(opts.stashLocalChanges) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.started) {
      return { ok: false, reason: "start-failed", message: data.error || "The update couldn't start." };
    }
  } catch {
    return { ok: false, reason: "start-failed", message: "The update couldn't start." };
  }

  opts.onPhase?.("installing");
  await sleep(2500);

  const start = Date.now();
  let sawServerDown = false;
  let oldVersionSince: number | null = null;

  while (Date.now() - start < 6 * 60 * 1000) {
    try {
      const res = await fetch("/api/system/health", { cache: "no-store" });
      const health = res.ok ? await res.json() : null;
      const version = String(health?.version || "").replace(/^v/i, "");
      if (health?.ok && version === expected) {
        updatePrefs.clear();
        return { ok: true };
      }
      if (health?.ok && sawServerDown) {
        // Back up, but still on the old version: the updater gave up and
        // restarted what was there. Allow a short grace period before saying so.
        oldVersionSince ??= Date.now();
        if (Date.now() - oldVersionSince > 15000) {
          return {
            ok: false,
            reason: "not-applied",
            message: `The update didn't apply. You're still on v${version}, and nothing was lost.`,
          };
        }
      }
    } catch {
      sawServerDown = true;
    }
    await sleep(1500);
  }

  return {
    ok: false,
    reason: "timeout",
    message: "JobTrack is taking longer than usual to restart. Open it again from your desktop shortcut.",
  };
}
