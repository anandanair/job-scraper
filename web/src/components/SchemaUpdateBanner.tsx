"use client";

import React, { useState, useEffect } from "react";
import { toast } from "sonner";
import { copyToClipboard } from "@/lib/clipboard";
import { isPairedPhoneInBrowser } from "@/lib/phone-access/marker";
import { usePathname } from "next/navigation";
import {
  Database,
  ExternalLink,
  Copy,
  Check,
  Sparkles,
  X,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
} from "@/components/ui/app-dialog";

interface PendingMigration {
  id: string;
  title: string;
  description: string;
}

interface SchemaStatusResponse {
  state?: "not_configured" | "unreachable" | "up_to_date" | "pending";
  hasPendingMigrations: boolean;
  boosterAvailable?: boolean;
  pendingMigrations?: PendingMigration[];
  sql?: string;
  sqlEditorUrl?: string;
  /** Local database: updates apply on their own; this only reports a failure. */
  local?: boolean;
}

export default function SchemaUpdateBanner() {
  const pathname = usePathname();
  const [status, setStatus] = useState<SchemaStatusResponse | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [showSqlDetails, setShowSqlDetails] = useState(false);

  useEffect(() => {
    // Skip checking on setup wizard pages
    if (pathname?.startsWith("/setup")) return;
    // Database updates are applied on the computer.
    if (isPairedPhoneInBrowser()) return;

    // Check once per page load. The endpoint is read-only, but there is no
    // reason to re-poll on every client-side navigation.
    let cancelled = false;
    fetch("/api/system/schema-status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SchemaStatusResponse | null) => {
        if (cancelled || !data?.hasPendingMigrations) return;
        if (data.local) {
          toast.error("Couldn't update your data", {
            id: "local-db-update-failed",
            description: "Restart Shortlisted to try again.",
            duration: 15000,
          });
          return;
        }
        setStatus(data);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCopy = () => {
    if (!status?.sql) return;
    void copyToClipboard(status.sql).then((ok) => {
      if (!ok) {
        toast.error("Couldn't copy to the clipboard");
        return;
      }
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
    });
  };

  const handleVerify = async () => {
    setIsVerifying(true);
    try {
      const res = await fetch("/api/system/schema-status", { method: "POST" });
      const data = await res.json();
      if (data.verified) {
        setStatus(null);
        setIsOpen(false);
      } else if (data.state === "unreachable") {
        toast.error("Could not reach your Supabase project. Check your connection and try again.");
      } else {
        toast.error("Update not detected yet. Please make sure you pasted the SQL and clicked 'Run' in your Supabase SQL Editor.");
      }
    } catch {
      toast.error("Failed to verify database. Please check your connection and try again.");
    } finally {
      setIsVerifying(false);
    }
  };

  if (!status?.hasPendingMigrations || dismissed || pathname?.startsWith("/setup")) {
    return null;
  }

  return (
    <>
      {/* Top Notification Banner */}
      <div className="bg-linear-to-r from-hero-streak-start via-hero-streak-mid to-hero-streak-end border-b border-hero-streak-border text-foreground">
        <div className="max-w-7xl mx-auto py-2.5 px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex items-center space-x-2.5">
            <div className="bg-warning-soft p-1 rounded-md">
              <Database className="h-4 w-4 text-warning" />
            </div>
            <span className="font-semibold">
              {status.boosterAvailable ? "Database Update Ready:" : "Database Update Available:"}
            </span>
            <span className="hidden sm:inline text-muted-foreground">
              {status.boosterAvailable
                ? "New features ready to apply with 1-click automated update."
                : "New features require a quick database schema update."}
            </span>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => setIsOpen(true)}
              className="inline-flex items-center px-3 py-1 bg-inverse text-inverse-foreground font-semibold rounded-md shadow-sm hover:bg-inverse-hover transition-colors text-xs cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 mr-1" />
              {status.boosterAvailable ? "Update Database" : "Review & Apply"}
            </button>
            <button
              onClick={() => setDismissed(true)}
              className="text-muted-foreground hover:text-foreground p-1 rounded transition-colors"
              title="Dismiss banner for this session"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Modal */}
      <AppDialog
        open={isOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setIsOpen(false);
        }}
        size="lg"
        dismissible={!isVerifying}
      >
        <AppDialogHeader
          icon={<Database className="size-5" />}
          tone="brand"
          title={
            status.boosterAvailable
              ? "Automatic Database Update"
              : "Database Schema Update"
          }
          description={
            status.boosterAvailable
              ? `${status.pendingMigrations?.length || 0} pending schema migration(s) ready to apply automatically`
              : "One-time update to enable automated migrations & latest features"
          }
        />

        <AppDialogBody className="space-y-4">
          {status.boosterAvailable ? (
            /* 1-Click Automated Flow */
            <div className="space-y-4">
              <div className="flex items-start space-x-3 rounded-xl border border-success-border bg-success-soft p-4">
                <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                <div className="text-xs leading-relaxed text-success-soft-foreground">
                  <span className="mb-1 block text-sm font-bold text-success-soft-foreground">
                    1-Click Auto-Update Available
                  </span>
                  Your database has the automated migration booster installed. Click below to apply all pending schema updates in seconds without leaving Shortlisted or pasting SQL into Supabase.
                </div>
              </div>

              <div className="rounded-xl border border-border bg-muted p-3.5">
                <p className="mb-2 text-xs font-semibold text-foreground-secondary">Pending Updates:</p>
                <ul className="space-y-1.5 text-xs text-muted-foreground">
                  {status.pendingMigrations?.map((m) => (
                    <li key={m.id} className="flex items-start space-x-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                      <span>
                        <strong className="text-foreground-secondary">{m.title}</strong>: {m.description}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Optional SQL Inspection Toggle */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowSqlDetails(!showSqlDetails)}
                  className="text-xs font-medium text-primary underline hover:text-primary-soft-foreground cursor-pointer"
                >
                  {showSqlDetails ? "Hide SQL Preview" : "View SQL Details (Advanced)"}
                </button>

                {showSqlDetails && (
                  <div className="mt-2 space-y-2">
                    <div className="max-h-48 overflow-x-auto rounded-xl border border-inverse bg-inverse p-3.5">
                      <pre className="whitespace-pre font-mono text-xs text-success">
                        {status.sql}
                      </pre>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center rounded-lg bg-surface-raised px-3 py-1.5 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-border cursor-pointer"
                    >
                      {isCopied ? (
                        <>
                          <Check className="mr-1 h-3.5 w-3.5 text-success" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="mr-1 h-3.5 w-3.5" />
                          Copy SQL
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Legacy Manual SQL Flow */
            <div className="space-y-4">
              <div className="flex items-start space-x-3 rounded-xl border border-primary-border bg-primary-soft p-3.5">
                <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div className="text-xs leading-relaxed text-primary-soft-foreground">
                  <span className="font-semibold">Future Auto-Update Booster:</span> This update installs the secure{" "}
                  <code className="rounded bg-card px-1.5 py-0.5 font-mono text-primary-soft-foreground">
                    exec_migration
                  </code>{" "}
                  helper. Once applied, all future schema changes will happen{" "}
                  <strong>100% automatically</strong> in the background without needing manual updates ever again!
                </div>
              </div>

              <div>
                <p className="mb-2 text-sm font-medium text-foreground-secondary">
                  Follow these 2 steps to apply the update (~15 seconds):
                </p>
                <ol className="mb-3 list-inside list-decimal space-y-1 text-xs text-muted-foreground">
                  <li>Click <strong>Copy SQL</strong> below.</li>
                  <li>
                    Click <strong>Open Supabase SQL Editor</strong>, paste into the editor, and click <strong>Run</strong>.
                  </li>
                </ol>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center rounded-lg bg-inverse px-4 py-2 text-xs font-semibold text-inverse-foreground shadow-xs transition-colors hover:bg-inverse-hover cursor-pointer"
                >
                  {isCopied ? (
                    <>
                      <Check className="mr-1.5 h-4 w-4 text-success-soft-foreground" />
                      Copied to Clipboard!
                    </>
                  ) : (
                    <>
                      <Copy className="mr-1.5 h-4 w-4" />
                      Copy Migration SQL
                    </>
                  )}
                </button>

                {status.sqlEditorUrl && (
                  <a
                    href={status.sqlEditorUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center rounded-lg bg-success px-4 py-2 text-xs font-semibold text-success-foreground shadow-xs transition-colors hover:bg-success/90"
                  >
                    Open Supabase SQL Editor
                    <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-muted-foreground">
                  <span>SQL PREVIEW</span>
                  <span className="text-[11px] font-normal text-subtle-foreground">Read-only</span>
                </div>
                <div className="max-h-48 overflow-x-auto rounded-xl border border-inverse bg-inverse p-3.5">
                  <pre className="whitespace-pre font-mono text-xs text-success">
                    {status.sql}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </AppDialogBody>

        <AppDialogFooter>
          <button
            type="button"
            disabled={isVerifying}
            onClick={() => setIsOpen(false)}
            className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
          >
            Close
          </button>

          <button
            type="button"
            onClick={handleVerify}
            disabled={isVerifying}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-inverse px-4 text-xs font-semibold text-inverse-foreground shadow-xs transition-colors hover:bg-inverse-hover disabled:opacity-50 cursor-pointer"
          >
            {isVerifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>
                  {status.boosterAvailable ? "Applying Database Updates..." : "Verifying Database..."}
                </span>
              </>
            ) : status.boosterAvailable ? (
              <>
                <Sparkles className="h-4 w-4 text-warning-soft-foreground" />
                <span>Apply Updates Automatically</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4 text-success" />
                <span>I&apos;ve Run the SQL (Verify &amp; Done)</span>
              </>
            )}
          </button>
        </AppDialogFooter>
      </AppDialog>
    </>
  );
}

