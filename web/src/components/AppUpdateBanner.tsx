"use client";

import React, { useState, useEffect, useCallback } from "react";
import { usePathname } from "next/navigation";
import {
  Sparkles,
  RefreshCw,
  X,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  GitFork,
  Download,
  Clock,
  Loader2,
  Wrench,
} from "lucide-react";

export interface AppUpdateStatusResponse {
  currentVersion: string;
  buildVersion?: string | null;
  installMode: "git" | "archive" | "vercel";
  hasGit: boolean;
  gitDirty: boolean;
  automationMode?: string | null;
  upstreamUrl: string;
  latestRelease: {
    version: string;
    tag: string;
    name: string;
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

const SKIPPED_VERSION_KEY = "jobtrack_skipped_version";
const SNOOZE_UNTIL_KEY = "jobtrack_update_snooze_until";

export default function AppUpdateBanner() {
  const pathname = usePathname();
  const [status, setStatus] = useState<AppUpdateStatusResponse | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [stashLocalChanges, setStashLocalChanges] = useState(false);

  // Update progress overlay
  const [isUpdating, setIsUpdating] = useState(false);
  const [updatePhase, setUpdatePhase] = useState<string>("");
  const [updateError, setUpdateError] = useState<string | null>(null);

  // Optional 1-click Fork Sync inside modal
  const [forkToken, setForkToken] = useState("");
  const [isSyncingFork, setIsSyncingFork] = useState(false);
  const [forkSyncMessage, setForkSyncMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const checkUpdates = useCallback(async (forceRefresh = false) => {
    try {
      const url = forceRefresh
        ? "/api/system/app-update?refresh=1"
        : "/api/system/app-update";
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = (await res.json()) as AppUpdateStatusResponse;
      setStatus(data);

      if (data.updateAvailable && data.latestRelease?.version) {
        try {
          const skipped = localStorage.getItem(SKIPPED_VERSION_KEY);
          const snoozeRaw = localStorage.getItem(SNOOZE_UNTIL_KEY);
          const snoozeUntil = snoozeRaw ? parseInt(snoozeRaw, 10) : 0;
          if (
            skipped === data.latestRelease.version ||
            (snoozeUntil && Date.now() < snoozeUntil)
          ) {
            setBannerDismissed(true);
          } else {
            setBannerDismissed(false);
          }
        } catch {
          setBannerDismissed(false);
        }
      }
      return data;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (pathname?.startsWith("/setup")) return;
    checkUpdates(false);
  }, [pathname, checkUpdates]);

  // Allow Settings or other pages to open this modal on demand
  useEffect(() => {
    const handleOpenEvent = async (ev: Event) => {
      const custom = ev as CustomEvent<{ refresh?: boolean }>;
      setIsModalOpen(true);
      setUpdateError(null);
      if (custom.detail?.refresh || !status) {
        await checkUpdates(true);
      }
    };
    window.addEventListener("jobtrack:open-update-modal", handleOpenEvent);
    return () =>
      window.removeEventListener("jobtrack:open-update-modal", handleOpenEvent);
  }, [checkUpdates, status]);

  const handleSnooze = () => {
    try {
      const tomorrow = Date.now() + 24 * 60 * 60 * 1000;
      localStorage.setItem(SNOOZE_UNTIL_KEY, String(tomorrow));
    } catch {}
    setBannerDismissed(true);
    setIsModalOpen(false);
  };

  const handleSkipVersion = () => {
    if (status?.latestRelease?.version) {
      try {
        localStorage.setItem(SKIPPED_VERSION_KEY, status.latestRelease.version);
      } catch {}
    }
    setBannerDismissed(true);
    setIsModalOpen(false);
  };

  const handleStartUpdate = async () => {
    if (!status?.latestRelease) return;
    setIsUpdating(true);
    setUpdateError(null);
    setUpdatePhase(
      `Downloading v${status.latestRelease.version} and preparing restart...`
    );

    try {
      const res = await fetch("/api/system/app-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetTag: status.latestRelease.tag,
          stashLocalChanges,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to start updater.");
      }

      setUpdatePhase(
        "Installing update, building app, and restarting JobTrack server (this usually takes 20–45 seconds)..."
      );

      const expectedVersion = status.latestRelease.version.replace(/^v/i, "");
      const startTime = Date.now();
      const maxWaitMs = 120000;

      // Wait briefly so the old process exits cleanly before polling
      await new Promise((r) => setTimeout(r, 2500));

      while (Date.now() - startTime < maxWaitMs) {
        try {
          const healthRes = await fetch("/api/system/health", {
            cache: "no-store",
          });
          if (healthRes.ok) {
            const health = await healthRes.json();
            if (health?.ok) {
              if (
                health.version === expectedVersion ||
                Date.now() - startTime > 8000
              ) {
                setUpdatePhase("JobTrack updated! Reloading...");
                try {
                  localStorage.removeItem(SKIPPED_VERSION_KEY);
                  localStorage.removeItem(SNOOZE_UNTIL_KEY);
                } catch {}
                window.location.reload();
                return;
              }
            }
          }
        } catch {
          // Server is restarting; keep polling
        }
        await new Promise((r) => setTimeout(r, 1500));
      }

      setUpdateError(
        "Update is taking longer than expected. Check .jobtrack/last-update.log or double-click your JobTrack shortcut to start."
      );
      setIsUpdating(false);
    } catch (err: any) {
      setUpdateError(err?.message || "Update failed.");
      setIsUpdating(false);
    }
  };

  const handleSyncFork = async () => {
    if (!forkToken.trim()) return;
    setIsSyncingFork(true);
    setForkSyncMessage(null);
    try {
      const res = await fetch("/api/system/fork-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: forkToken.trim(),
          owner: status?.forkStatus?.owner,
          repo: status?.forkStatus?.repo,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to sync fork.");
      }
      setForkSyncMessage({
        type: "success",
        text: data.message || "Fork synced with upstream!",
      });
      setForkToken("");
      await checkUpdates(true);
    } catch (err: any) {
      setForkSyncMessage({
        type: "error",
        text: err?.message || "Could not sync fork.",
      });
    } finally {
      setIsSyncingFork(false);
    }
  };

  if (pathname?.startsWith("/setup")) {
    return null;
  }

  const release = status?.latestRelease;
  const showBanner = Boolean(status?.updateAvailable && release && !bannerDismissed);

  return (
    <>
      {showBanner && release && (
        <div className="bg-gradient-to-r from-indigo-600 via-violet-600 to-slate-900 text-white shadow-sm">
          <div className="max-w-7xl mx-auto py-2 px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2.5">
              <div className="bg-white/20 p-1 rounded-md">
                <Sparkles className="h-3.5 w-3.5 text-white" />
              </div>
              <span className="font-bold">
                JobTrack v{release.version} is available!
              </span>
              <span className="hidden md:inline text-indigo-100">
                (Current: v{status?.currentVersion}) — New features &amp; fixes ready.
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsModalOpen(true)}
                className="bg-white text-indigo-700 hover:bg-indigo-50 px-3 py-1 rounded-lg font-bold text-xs shadow-xs transition cursor-pointer"
              >
                What&apos;s New &amp; Update
              </button>
              <button
                type="button"
                onClick={handleSnooze}
                className="p-1 text-indigo-100 hover:text-white rounded transition"
                title="Remind me tomorrow"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* What's New & Update Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-slate-900 to-indigo-950 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-white/10">
                  <Sparkles className="w-5 h-5 text-indigo-300" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold">
                    {release
                      ? status?.updateAvailable
                        ? `Update Available: ${release.name}`
                        : `JobTrack ${release.name}`
                      : "JobTrack Version & Updates"}
                  </h2>
                  <p className="text-xs text-indigo-200">
                    Installed: <span className="font-mono font-bold">v{status?.currentVersion || "..."}</span>
                    {release && (
                      <>
                        {" "}
                        • Latest:{" "}
                        <span className="font-mono font-bold">v{release.version}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              {!isUpdating && (
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto space-y-5 text-sm">
              {isUpdating ? (
                <div className="py-10 text-center space-y-4">
                  <Loader2 className="w-10 h-10 text-indigo-600 animate-spin mx-auto" />
                  <h3 className="text-base font-bold text-slate-900">
                    Updating JobTrack...
                  </h3>
                  <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                    {updatePhase}
                  </p>
                </div>
              ) : (
                <>
                  {!release ? (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
                      <p className="font-semibold text-slate-800">
                        {status?.releaseError
                          ? "Could not check GitHub Releases right now."
                          : "No published GitHub Releases found yet."}
                      </p>
                      <p>
                        {status?.releaseError ||
                          "You are running the current codebase. Future tagged releases on GitHub will appear here with What's New notes."}
                      </p>
                    </div>
                  ) : (
                    <>
                      {!status?.updateAvailable && (
                        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>
                            You&apos;re up to date on <strong>v{status?.currentVersion}</strong>!
                          </span>
                        </div>
                      )}

                      {/* Highlights */}
                      {release.parsed.highlights.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5" />
                            What&apos;s New
                          </h3>
                          <ul className="space-y-1.5 text-xs text-slate-700 bg-indigo-50/50 border border-indigo-100 rounded-xl p-4 list-disc pl-8">
                            {release.parsed.highlights.map((item, idx) => (
                              <li key={idx} className="leading-relaxed">
                                {item}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Fixed */}
                      {release.parsed.fixes.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                            <Wrench className="w-3.5 h-3.5" />
                            What&apos;s Fixed
                          </h3>
                          <ul className="space-y-1.5 text-xs text-slate-700 bg-emerald-50/50 border border-emerald-100 rounded-xl p-4 list-disc pl-8">
                            {release.parsed.fixes.map((item, idx) => (
                              <li key={idx} className="leading-relaxed">
                                {item}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Fallback raw notes if release used custom headings */}
                      {release.parsed.highlights.length === 0 &&
                        release.parsed.fixes.length === 0 &&
                        release.body && (
                          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                            {release.body}
                          </div>
                        )}
                    </>
                  )}

                  {/* Dirty git working tree warning */}
                  {status?.installMode === "git" && status?.gitDirty && status?.updateAvailable && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold">Uncommitted local changes detected</p>
                          <p className="text-amber-800 mt-0.5">
                            To avoid losing your local edits, JobTrack pauses Git updates unless you stash them first.
                          </p>
                        </div>
                      </div>
                      <label className="flex items-center gap-2 font-semibold cursor-pointer pl-6">
                        <input
                          type="checkbox"
                          checked={stashLocalChanges}
                          onChange={(e) => setStashLocalChanges(e.target.checked)}
                          className="rounded text-indigo-600 border-amber-300"
                        />
                        <span>Automatically stash my local edits before updating</span>
                      </label>
                    </div>
                  )}

                  {/* Fork Sync Status */}
                  {status?.forkStatus?.isBehind && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <GitFork className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold text-slate-900">
                              Your GitHub Fork ({status.forkStatus.owner}/{status.forkStatus.repo}) is{" "}
                              {status.forkStatus.behindBy} commit(s) behind
                            </p>
                            <p className="text-slate-600 mt-0.5">
                              If you use GitHub Actions or Vercel, sync your fork so cloud runs use the same code.
                            </p>
                          </div>
                        </div>
                        <a
                          href={status.forkStatus.forkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-indigo-600 hover:underline font-semibold inline-flex items-center gap-1 shrink-0"
                        >
                          <span>Open Fork</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="password"
                          value={forkToken}
                          onChange={(e) => setForkToken(e.target.value)}
                          placeholder="GitHub PAT (repo + workflow scope) to sync now..."
                          className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                        />
                        <button
                          type="button"
                          onClick={handleSyncFork}
                          disabled={isSyncingFork || !forkToken.trim()}
                          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 text-white rounded-lg font-bold text-xs flex items-center gap-1.5"
                        >
                          {isSyncingFork ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>Sync Fork</span>
                        </button>
                      </div>

                      {forkSyncMessage && (
                        <p
                          className={`text-[11px] font-semibold ${
                            forkSyncMessage.type === "success"
                              ? "text-emerald-700"
                              : "text-rose-700"
                          }`}
                        >
                          {forkSyncMessage.text}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Vercel notice */}
                  {status?.installMode === "vercel" && status?.updateAvailable && (
                    <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
                      <p className="font-bold">Running on Vercel Cloud</p>
                      <p className="mt-0.5 text-indigo-800">
                        Sync your GitHub fork above (or click &ldquo;Sync fork&rdquo; on GitHub) and Vercel will automatically build &amp; deploy v{release?.version}.
                      </p>
                    </div>
                  )}

                  {updateError && (
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{updateError}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            {!isUpdating && (
              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {release && (
                    <a
                      href={release.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-slate-600 hover:text-indigo-700 inline-flex items-center gap-1"
                    >
                      <span>View on GitHub</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {status?.updateAvailable && release && (
                    <>
                      <button
                        type="button"
                        onClick={handleSkipVersion}
                        className="px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 rounded-xl hover:bg-slate-200/60 transition"
                      >
                        Skip v{release.version}
                      </button>
                      <button
                        type="button"
                        onClick={handleSnooze}
                        className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl inline-flex items-center gap-1.5 transition"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Remind Later</span>
                      </button>
                      {status.installMode !== "vercel" && (
                        <button
                          type="button"
                          onClick={handleStartUpdate}
                          disabled={status.gitDirty && !stashLocalChanges}
                          className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 rounded-xl shadow-sm inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Update Now &amp; Restart</span>
                        </button>
                      )}
                    </>
                  )}
                  {!status?.updateAvailable && (
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition"
                    >
                      Close
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
