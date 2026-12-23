"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { copyToClipboard } from "@/lib/clipboard";
import { Cloud, Copy, Download, FlaskConical, FolderOpen, HardDrive, Loader2, Upload } from "lucide-react";
import { useDemoMode } from "@/components/demo/DemoProvider";
import { RestoreBackupButton } from "@/components/data/RestoreBackupButton";
import { MoveDataDialog } from "@/components/data/MoveDataDialog";
import { SettingsCard, SettingsSectionHeader } from "./SettingsPrimitives";

interface DataInfo {
  mode: "local" | "supabase" | null;
  localSupported: boolean;
  folder: string | null;
  sizeBytes: number | null;
  lastExportAt: string | null;
}

const actionButton =
  "inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 disabled:pointer-events-none cursor-pointer";
const primaryButton =
  "inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 disabled:pointer-events-none cursor-pointer";

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** Settings → Data: where Shortlisted keeps your data, plus backup and restore (local mode). */
export function DataSettings() {
  const [info, setInfo] = useState<DataInfo | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const { isDemo } = useDemoMode();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/data/info", { cache: "no-store" });
      if (res.ok) setInfo((await res.json()) as DataInfo);
    } catch {
      // The card shows a spinner until it loads.
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const download = async () => {
    setDownloading(true);
    const id = toast.loading("Preparing your backup…");
    try {
      const res = await fetch("/api/data/export");
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || "The backup could not be made.");
      }
      const name =
        /filename="([^"]+)"/.exec(res.headers.get("content-disposition") || "")?.[1] ||
        `shortlisted-backup-${new Date().toISOString().slice(0, 10)}.tar.gz`;
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success("Backup downloaded", { id, description: name });
      load();
    } catch (err) {
      toast.error("Couldn't make a backup", {
        id,
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setDownloading(false);
    }
  };

  const copyFolder = async () => {
    if (!info?.folder) return;
    const ok = await copyToClipboard(info.folder);
    if (ok) {
      toast.success("Folder path copied");
    } else {
      toast.error("Couldn't copy the folder path");
    }
  };

  if (isDemo) {
    // The real folder path, backups and moves belong to the user's own data.
    return (
      <div className="space-y-5">
        <SettingsSectionHeader title="Data" description="Where Shortlisted keeps your jobs, resumes and settings." />
        <SettingsCard className="flex items-start gap-3 text-sm">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info">
            <FlaskConical className="size-4" />
          </span>
          <div className="space-y-1">
            <p className="font-semibold text-foreground">You&apos;re in demo mode</p>
            <p className="text-muted-foreground">
              Backups, restoring and moving data work on your own data, so they&apos;re turned off here. Exit the demo to use them.
            </p>
          </div>
        </SettingsCard>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SettingsSectionHeader
        title="Data"
        description="Where Shortlisted keeps your jobs, resumes and settings."
      />

      {!info ? (
        <SettingsCard className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </SettingsCard>
      ) : info.mode === "local" ? (
        <>
          <SettingsCard className="space-y-4">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <FolderOpen className="size-4" />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-semibold text-foreground">On this computer</p>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 truncate rounded-lg bg-muted px-2 py-1 text-xs text-foreground-secondary" title={info.folder ?? ""}>
                    {info.folder}
                  </code>
                  <button type="button" onClick={copyFolder} className={actionButton} aria-label="Copy folder path">
                    <Copy className="size-3.5" /> Copy
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {info.sizeBytes !== null ? `Uses ${formatSize(info.sizeBytes)}. ` : ""}
                  {info.lastExportAt ? `Last backup: ${formatWhen(info.lastExportAt)}.` : "No backup yet."}
                </p>
              </div>
            </div>
          </SettingsCard>

          <SettingsCard className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Backups</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Download a backup to keep somewhere safe, or to move Shortlisted to another computer.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={download} disabled={downloading} className={primaryButton}>
                {downloading ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                {downloading ? "Preparing…" : "Download a backup"}
              </button>
              <RestoreBackupButton disabled={downloading} className={actionButton}>
                <Upload className="size-3.5" /> Restore from a backup
              </RestoreBackupButton>
            </div>
            <p className="text-xs text-muted-foreground">
              Restoring replaces everything in Shortlisted with the backup.
            </p>
          </SettingsCard>

          <SettingsCard className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Sync across devices</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Move your data to a free Supabase project to use Shortlisted on more than one computer and run
                searches in the cloud. The copy on this computer stays as it is.
              </p>
            </div>
            <button type="button" onClick={() => setMoveOpen(true)} className={actionButton}>
              <Cloud className="size-3.5" /> Move to Supabase
            </button>
          </SettingsCard>
        </>
      ) : (
        <SettingsCard className="space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Cloud className="size-4" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">Your data is in Supabase</p>
              <p className="text-xs text-muted-foreground">It syncs across devices, and Supabase keeps it safe.</p>
            </div>
          </div>
          {info.localSupported && (
            <div className="space-y-2 border-t border-border/60 pt-4">
              <p className="text-xs text-muted-foreground">
                Rather keep everything on this computer? Your Supabase project stays as it is, and runs move from
                GitHub to this computer.
              </p>
              <button type="button" onClick={() => setMoveOpen(true)} className={actionButton}>
                <HardDrive className="size-3.5" /> Move to this computer
              </button>
            </div>
          )}
        </SettingsCard>
      )}

      {info && (info.mode === "local" || info.mode === "supabase") && (
        <MoveDataDialog
          open={moveOpen}
          direction={info.mode === "local" ? "to-supabase" : "to-local"}
          onOpenChange={setMoveOpen}
        />
      )}
    </div>
  );
}
