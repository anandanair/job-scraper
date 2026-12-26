"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import type { AppUpdateStatusResponse } from "@/lib/app-update-client";
import { SettingsCard, SettingsDisclosure } from "../SettingsPrimitives";
import { repoPath, type GitRepoInfo } from "./repo";

/** The app's version, and keeping a GitHub copy up to date. */
export default function AppUpdatesCard({ repoInfo }: { repoInfo: GitRepoInfo }) {
  const [appUpdateInfo, setAppUpdateInfo] = useState<AppUpdateStatusResponse | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [forkToken, setForkToken] = useState("");
  const [syncingFork, setSyncingFork] = useState(false);

  const loadAppUpdateInfo = useCallback(async (refresh = false) => {
    setCheckingUpdates(true);
    try {
      const res = await fetch(`/api/system/app-update${refresh ? "?refresh=1" : ""}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json: AppUpdateStatusResponse = await res.json();
        setAppUpdateInfo(json);
        if (refresh) {
          if (json.updateAvailable && json.latestRelease) {
            toast.info(`Update available: v${json.latestRelease.version}`);
          } else if (json.releaseError) {
            toast.error(json.releaseError);
          } else {
            toast.success(`You are on the latest version (v${json.currentVersion}).`);
          }
        }
      }
    } catch {
      if (refresh) toast.error("Could not reach GitHub to check for updates.");
    } finally {
      setCheckingUpdates(false);
    }
  }, []);

  useEffect(() => {
    void loadAppUpdateInfo(false);
  }, [loadAppUpdateInfo]);

  const handleSyncFork = async () => {
    if (!forkToken.trim()) return;
    setSyncingFork(true);
    try {
      const res = await fetch("/api/system/fork-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: forkToken.trim(),
          owner: appUpdateInfo?.forkStatus?.owner || repoInfo.owner,
          repo: appUpdateInfo?.forkStatus?.repo || repoInfo.repo,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to sync fork.");
      } else {
        toast.success(json.message || "Fork synced!");
        setForkToken("");
        await loadAppUpdateInfo(true);
      }
    } catch (err: any) {
      toast.error(err?.message || "Network error syncing fork.");
    } finally {
      setSyncingFork(false);
    }
  };

  return (
    <SettingsCard className="space-y-4 lg:col-span-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground">App updates</h3>
            <span className="rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground-secondary">
              v{appUpdateInfo?.currentVersion || "2.1.0"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {appUpdateInfo?.installMode === "vercel"
              ? "Hosted on Vercel"
              : appUpdateInfo?.installMode === "electron"
              ? "Desktop app"
              : appUpdateInfo?.installMode === "portable"
              ? "Portable app"
              : appUpdateInfo?.installMode === "git"
              ? "Installed locally via Git"
              : "Installed locally"}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => loadAppUpdateInfo(true)}
          disabled={checkingUpdates}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`size-3.5 ${checkingUpdates ? "animate-spin" : ""}`} />
          <span>{checkingUpdates ? "Checking..." : "Check for updates"}</span>
        </button>

        {appUpdateInfo?.updateAvailable && appUpdateInfo.latestRelease ? (
          <Link
            href="/whats-new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            <Download className="size-3.5" />
            <span>See v{appUpdateInfo.latestRelease.version} and update</span>
          </Link>
        ) : (
          <Link
            href="/whats-new"
            className="text-xs font-semibold text-primary hover:underline"
          >
            What&apos;s new
          </Link>
        )}
      </div>

      {/* GitHub Repository & Fork Sync */}
      <SettingsDisclosure
        label="GitHub repository & fork sync"
        hint={
          repoInfo.isUpstream
            ? "Not forked"
            : appUpdateInfo?.forkStatus?.isBehind
            ? `${appUpdateInfo.forkStatus.behindBy} behind`
            : "In sync"
        }
      >
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-foreground-secondary">
              {repoPath(repoInfo)}
            </span>
            <a
              href={`https://github.com/${repoPath(repoInfo)}/actions`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
            >
              <span>GitHub Actions</span>
              <ExternalLink className="size-3" />
            </a>
          </div>

          {!repoInfo.isUpstream && appUpdateInfo?.forkStatus?.isBehind && (
            <div className="space-y-2 border-t border-border pt-2.5">
              <p className="text-muted-foreground">
                Your fork is {appUpdateInfo.forkStatus.behindBy} commit(s) behind upstream.
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={forkToken}
                  onChange={(e) => setForkToken(e.target.value)}
                  placeholder="GitHub token (repo + workflow)"
                  className="flex-1 rounded-xl border border-input bg-card px-3 py-1.5 text-xs text-foreground placeholder:text-subtle-foreground"
                />
                <button
                  type="button"
                  onClick={handleSyncFork}
                  disabled={syncingFork || !forkToken.trim()}
                  className="rounded-xl bg-inverse px-3 py-1.5 text-xs font-semibold text-inverse-foreground hover:bg-inverse-hover disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {syncingFork ? "Syncing..." : "Sync fork"}
                </button>
              </div>
            </div>
          )}
        </div>
      </SettingsDisclosure>
    </SettingsCard>
  );
}
