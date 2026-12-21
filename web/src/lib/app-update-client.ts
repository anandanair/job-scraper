"use client";

import { useEffect, useState } from "react";

declare global {
  interface Window {
    shortlistedDesktop?: {
      isDesktop: true;
      installUpdate?: (opts?: { version?: string; tag?: string }) => Promise<{
        ok: boolean;
        error?: string;
      }>;
      /** Download progress of a desktop update; returns an unsubscribe function. */
      onUpdateProgress?: (cb: (p: { percent: number }) => void) => () => void;
      getSchedulerStatus?: () => Promise<{
        trayEnabled: boolean;
        launchAtLogin: boolean;
      }>;
      setLaunchAtLogin?: (enabled: boolean) => Promise<boolean>;
      runPipelineNow?: () => Promise<{ started: boolean }>;
      showWindow?: () => Promise<void>;
      /** Saves the app's resolved colors for the desktop startup loading screen. */
      reportTheme?: (theme: {
        dark: boolean;
        background: string;
        foreground: string;
        muted: string;
        primary: string;
      }) => void;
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
  /** A newer release exists, but this install's files are still being uploaded. */
  updatePending?: boolean;
  /** Last run of the updater on this install (from .shortlisted/last-update.log). */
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

export const SKIPPED_KEY = "shortlisted_skipped_version";
export const SNOOZE_KEY = "shortlisted_update_snooze_until";
export const TOASTED_KEY = "shortlisted_update_toasted";
/** Newest installed version whose notes the user has seen on /whats-new. */
export const WHATS_NEW_SEEN_KEY = "shortlisted_whats_new_seen";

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

const STATUS_EVENT = "shortlisted:update-status";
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

export type UpdateStepState = "pending" | "active" | "done" | "skipped" | "warning" | "failed";

export interface UpdateStep {
  id: string;
  label: string;
  state: UpdateStepState;
  detail: string | null;
}

/** Progress of an update, as written by scripts/updater.mjs (update-status.json). */
export interface UpdateProgress {
  id?: string;
  state: "running" | "succeeded" | "rolled-back" | "failed" | "none";
  from?: string;
  to?: string | null;
  step?: string | null;
  message?: string | null;
  logTail?: string | null;
  steps: UpdateStep[];
}

export type UpdateOutcome =
  | { ok: true }
  | {
      ok: false;
      reason: "start-failed" | "not-applied" | "timeout";
      message: string;
      /** Label of the step that failed, when known. */
      failedStep?: string | null;
      logTail?: string | null;
    };

const DEFAULT_STEPS: UpdateStep[] = [
  { id: "download", label: "Download", state: "pending", detail: null },
  { id: "install", label: "Install", state: "pending", detail: null },
  { id: "build", label: "Build", state: "pending", detail: null },
  { id: "restart", label: "Restart", state: "pending", detail: null },
  { id: "database", label: "Database", state: "pending", detail: null },
];

/** What the progress view shows before the updater reports anything. */
export function initialProgress(desktop: boolean): UpdateProgress {
  return {
    state: "running",
    steps: desktop
      ? [
          { id: "download", label: "Download", state: "active", detail: null },
          { id: "restart", label: "Install and restart", state: "pending", detail: null },
        ]
      : DEFAULT_STEPS.map((s, i) => ({ ...s, state: i === 0 ? "active" : "pending" })),
  };
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function readJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Desktop app: electron-updater downloads, then quits and reinstalls itself. */
async function runDesktopUpdate(
  version: string,
  tag: string,
  onProgress?: (p: UpdateProgress) => void
): Promise<UpdateOutcome> {
  const desktop = window.shortlistedDesktop!;
  const progress = initialProgress(true);
  onProgress?.(progress);
  const off = desktop.onUpdateProgress?.(({ percent }) => {
    progress.steps[0].detail = `${Math.round(percent)}%`;
    onProgress?.({ ...progress, steps: [...progress.steps] });
  });
  try {
    const res = await desktop.installUpdate!({ version, tag });
    if (!res?.ok) {
      return { ok: false, reason: "start-failed", message: res?.error || "The update couldn't be downloaded." };
    }
    progress.steps = [
      { ...progress.steps[0], state: "done", detail: null },
      { ...progress.steps[1], state: "active", detail: "Shortlisted closes and reopens by itself" },
    ];
    onProgress?.({ ...progress });
    updatePrefs.clear();
    return { ok: true };
  } catch (err: any) {
    return { ok: false, reason: "start-failed", message: err?.message || "The update couldn't be downloaded." };
  } finally {
    off?.();
  }
}

/**
 * Starts the update and follows it step by step until Shortlisted is back.
 * Success only counts when the restarted server reports the expected version;
 * on failure the updater has already rolled back to the previous version.
 */
export async function runAppUpdate(opts: {
  tag: string;
  version: string;
  stashLocalChanges?: boolean;
  onProgress?: (progress: UpdateProgress) => void;
}): Promise<UpdateOutcome> {
  const expected = opts.version.replace(/^v/i, "");

  if (typeof window !== "undefined" && window.shortlistedDesktop?.installUpdate) {
    return runDesktopUpdate(expected, opts.tag, opts.onProgress);
  }

  opts.onProgress?.(initialProgress(false));

  let updateId: string | null = null;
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
    updateId = data.updateId || null;
  } catch {
    return { ok: false, reason: "start-failed", message: "The update couldn't start." };
  }

  await sleep(1500);
  const start = Date.now();

  while (Date.now() - start < 10 * 60 * 1000) {
    const status = await readJson<UpdateProgress>("/api/system/update-status");
    const ours = status && status.steps && (!updateId || status.id === updateId);

    if (ours) {
      opts.onProgress?.(status);
      if (status.state === "succeeded") {
        updatePrefs.clear();
        return { ok: true };
      }
      if (status.state === "rolled-back" || status.state === "failed") {
        // Wait until the previous version answers again before showing the result.
        const health = await readJson<{ ok?: boolean }>("/api/system/health");
        if (health?.ok) {
          const failed = status.steps.find((s) => s.state === "failed");
          return {
            ok: false,
            reason: "not-applied",
            message: status.message || "The update didn't apply, and nothing was lost.",
            failedStep: failed?.label ?? null,
            logTail: status.logTail ?? null,
          };
        }
      }
    } else if (!updateId) {
      // Older updater without a status file: fall back to the version check.
      const health = await readJson<{ ok?: boolean; version?: string }>("/api/system/health");
      if (health?.ok && String(health.version || "").replace(/^v/i, "") === expected) {
        updatePrefs.clear();
        return { ok: true };
      }
    }
    await sleep(1200);
  }

  return {
    ok: false,
    reason: "timeout",
    message: "Shortlisted is taking longer than usual to restart. Open it again from your desktop shortcut.",
  };
}
