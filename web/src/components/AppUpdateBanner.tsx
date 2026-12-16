"use client";

import React, { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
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
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
} from "@/components/ui/app-dialog";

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

  // Optional 1-click Fork Sync inside modal
  const [forkToken, setForkToken] = useState("");
  const [isSyncingFork, setIsSyncingFork] = useState(false);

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

      toast.error("Update is taking longer than expected.", {
        description: "Check .jobtrack/last-update.log or double-click your JobTrack shortcut to start.",
        duration: Infinity,
      });
      setIsUpdating(false);
    } catch (err: any) {
      toast.error(err?.message || "Update failed.");
      setIsUpdating(false);
    }
  };

  const handleSyncFork = async () => {
    if (!forkToken.trim()) return;
    setIsSyncingFork(true);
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
      toast.success(data.message || "Fork synced with upstream!");
      setForkToken("");
      await checkUpdates(true);
    } catch (err: any) {
      toast.error(err?.message || "Could not sync fork.");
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
        <div className="bg-linear-to-r from-hero-primary-start via-hero-primary-mid to-hero-primary-end border-b border-hero-primary-border text-foreground">
          <div className="max-w-7xl mx-auto py-2 px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2.5">
              <div className="bg-primary-soft p-1 rounded-md">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
              </div>
              <span className="font-bold">
                JobTrack v{release.version} is available!
              </span>
              <span className="hidden md:inline text-muted-foreground">
                (Current: v{status?.currentVersion}) — New features &amp; fixes ready.
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsModalOpen(true)}
                className="bg-primary text-primary-foreground hover:bg-primary/90 px-3 py-1 rounded-lg font-bold text-xs shadow-xs transition cursor-pointer"
              >
                What&apos;s New &amp; Update
              </button>
              <button
                type="button"
                onClick={handleSnooze}
                className="p-1 text-muted-foreground hover:text-foreground rounded transition"
                title="Remind me tomorrow"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* What's New & Update Modal */}
      <AppDialog
        open={isModalOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setIsModalOpen(false);
        }}
        size="lg"
        dismissible={!isUpdating}
      >
        <AppDialogHeader
          icon={<Sparkles className="size-5" />}
          tone="brand"
          title={
            release
              ? status?.updateAvailable
                ? `Update Available: ${release.name}`
                : `JobTrack ${release.name}`
              : "JobTrack Version & Updates"
          }
          description={
            <span>
              Installed:{" "}
              <span className="font-mono font-semibold text-foreground-secondary">
                v{status?.currentVersion || "..."}
              </span>
              {release && (
                <>
                  {" · Latest: "}
                  <span className="font-mono font-semibold text-foreground-secondary">
                    v{release.version}
                  </span>
                </>
              )}
            </span>
          }
        />

        <AppDialogBody className="space-y-5 text-sm">
          {isUpdating ? (
            <div className="space-y-4 py-10 text-center">
              <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
              <h3 className="text-base font-bold text-foreground">
                Updating JobTrack...
              </h3>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-muted-foreground">
                {updatePhase}
              </p>
            </div>
          ) : (
            <>
              {!release ? (
                <div className="space-y-2 rounded-xl border border-border bg-muted p-4 text-xs text-muted-foreground">
                  <p className="font-semibold text-foreground-secondary">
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
                    <div className="flex items-center gap-2.5 rounded-xl border border-success-border bg-success-soft p-3.5 text-xs text-success-soft-foreground">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                      <span>
                        You&apos;re up to date on <strong>v{status?.currentVersion}</strong>!
                      </span>
                    </div>
                  )}

                  {/* Highlights */}
                  {release.parsed.highlights.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-primary-soft-foreground">
                        <Sparkles className="h-3.5 w-3.5" />
                        What&apos;s New
                      </h3>
                      <ul className="list-disc space-y-1.5 rounded-xl border border-primary-border bg-primary-soft/50 p-4 pl-8 text-xs text-foreground-secondary">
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
                      <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-success-soft-foreground">
                        <Wrench className="h-3.5 w-3.5" />
                        What&apos;s Fixed
                      </h3>
                      <ul className="list-disc space-y-1.5 rounded-xl border border-success-border bg-success-soft/50 p-4 pl-8 text-xs text-foreground-secondary">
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
                      <div className="max-h-60 overflow-y-auto rounded-xl border border-border bg-muted p-4 text-xs leading-relaxed whitespace-pre-wrap text-foreground-secondary">
                        {release.body}
                      </div>
                    )}
                </>
              )}

              {/* Dirty git working tree warning */}
              {status?.installMode === "git" && status?.gitDirty && status?.updateAvailable && (
                <div className="space-y-2 rounded-xl border border-warning-border bg-warning-soft p-3.5 text-xs text-warning-soft-foreground">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    <div>
                      <p className="font-bold">Uncommitted local changes detected</p>
                      <p className="mt-0.5 text-warning-soft-foreground">
                        To avoid losing your local edits, JobTrack pauses Git updates unless you stash them first.
                      </p>
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 pl-6 font-semibold">
                    <input
                      type="checkbox"
                      checked={stashLocalChanges}
                      onChange={(e) => setStashLocalChanges(e.target.checked)}
                      className="rounded border-warning/50 text-primary"
                    />
                    <span>Automatically stash my local edits before updating</span>
                  </label>
                </div>
              )}

              {/* Fork Sync Status */}
              {status?.forkStatus?.isBehind && (
                <div className="space-y-3 rounded-xl border border-border bg-muted p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <GitFork className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <div>
                        <p className="font-bold text-foreground">
                          Your GitHub Fork ({status.forkStatus.owner}/{status.forkStatus.repo}) is{" "}
                          {status.forkStatus.behindBy} commit(s) behind
                        </p>
                        <p className="mt-0.5 text-muted-foreground">
                          If you use GitHub Actions or Vercel, sync your fork so cloud runs use the same code.
                        </p>
                      </div>
                    </div>
                    <a
                      href={status.forkStatus.forkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary hover:underline"
                    >
                      <span>Open Fork</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={forkToken}
                      onChange={(e) => setForkToken(e.target.value)}
                      placeholder="GitHub PAT (repo + workflow scope) to sync now..."
                      className="flex-1 rounded-lg border border-border-strong bg-card px-3 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleSyncFork}
                      disabled={isSyncingFork || !forkToken.trim()}
                      className="flex items-center gap-1.5 rounded-lg bg-inverse px-3 py-1.5 text-xs font-bold text-inverse-foreground hover:bg-inverse-hover disabled:bg-border-strong cursor-pointer"
                    >
                      {isSyncingFork ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      <span>Sync Fork</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Vercel notice */}
              {status?.installMode === "vercel" && status?.updateAvailable && (
                <div className="rounded-xl border border-primary-border bg-primary-soft p-3.5 text-xs text-primary-soft-foreground">
                  <p className="font-bold">Running on Vercel Cloud</p>
                  <p className="mt-0.5 text-primary-soft-foreground">
                    Sync your GitHub fork above (or click &ldquo;Sync fork&rdquo; on GitHub) and Vercel will automatically build &amp; deploy v{release?.version}.
                  </p>
                </div>
              )}
            </>
          )}
        </AppDialogBody>

        {!isUpdating && (
          <AppDialogFooter
            meta={
              release ? (
                <a
                  href={release.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary-soft-foreground"
                >
                  <span>View on GitHub</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : undefined
            }
          >
            {status?.updateAvailable && release ? (
              <>
                <button
                  type="button"
                  onClick={handleSkipVersion}
                  className="rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-border/60 hover:text-foreground-secondary cursor-pointer"
                >
                  Skip v{release.version}
                </button>
                <button
                  type="button"
                  onClick={handleSnooze}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground-secondary transition hover:bg-surface-raised cursor-pointer"
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Remind Later</span>
                </button>
                {status.installMode !== "vercel" && (
                  <button
                    type="button"
                    onClick={handleStartUpdate}
                    disabled={status.gitDirty && !stashLocalChanges}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-inverse px-4 py-2 text-xs font-semibold text-inverse-foreground shadow-xs transition hover:bg-inverse-hover disabled:bg-border-strong cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Update Now &amp; Restart</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer"
              >
                Close
              </button>
            )}
          </AppDialogFooter>
        )}
      </AppDialog>
    </>
  );
}
