"use client";

import React, { useState, useEffect } from "react";
import { toast } from "sonner";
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

    // Check once per page load. The endpoint is read-only, but there is no
    // reason to re-poll on every client-side navigation.
    let cancelled = false;
    fetch("/api/system/schema-status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SchemaStatusResponse | null) => {
        if (!cancelled && data?.hasPendingMigrations) {
          setStatus(data);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCopy = () => {
    if (!status?.sql) return;
    navigator.clipboard.writeText(status.sql);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2500);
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
      <div className="bg-gradient-to-r from-amber-500 via-amber-600 to-indigo-600 text-white shadow-md">
        <div className="max-w-7xl mx-auto py-2.5 px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex items-center space-x-2.5">
            <div className="bg-white/20 p-1 rounded-md">
              <Database className="h-4 w-4 text-white" />
            </div>
            <span className="font-semibold">
              {status.boosterAvailable ? "Database Update Ready:" : "Database Update Available:"}
            </span>
            <span className="hidden sm:inline text-amber-100">
              {status.boosterAvailable
                ? "New features ready to apply with 1-click automated update."
                : "New features require a quick database schema update."}
            </span>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => setIsOpen(true)}
              className="inline-flex items-center px-3 py-1 bg-white text-amber-900 font-semibold rounded-md shadow-sm hover:bg-amber-50 transition-colors text-xs cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 mr-1 text-amber-600" />
              {status.boosterAvailable ? "Update Database" : "Review & Apply"}
            </button>
            <button
              onClick={() => setDismissed(true)}
              className="text-white/80 hover:text-white p-1 rounded transition-colors"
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
              <div className="flex items-start space-x-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div className="text-xs leading-relaxed text-emerald-950">
                  <span className="mb-1 block text-sm font-bold text-emerald-900">
                    1-Click Auto-Update Available
                  </span>
                  Your database has the automated migration booster installed. Click below to apply all pending schema updates in seconds without leaving JobTrack or pasting SQL into Supabase.
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="mb-2 text-xs font-semibold text-slate-700">Pending Updates:</p>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {status.pendingMigrations?.map((m) => (
                    <li key={m.id} className="flex items-start space-x-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span>
                        <strong className="text-slate-800">{m.title}</strong>: {m.description}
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
                  className="text-xs font-medium text-indigo-600 underline hover:text-indigo-800 cursor-pointer"
                >
                  {showSqlDetails ? "Hide SQL Preview" : "View SQL Details (Advanced)"}
                </button>

                {showSqlDetails && (
                  <div className="mt-2 space-y-2">
                    <div className="max-h-48 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-3.5">
                      <pre className="whitespace-pre font-mono text-xs text-emerald-400">
                        {status.sql}
                      </pre>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200 cursor-pointer"
                    >
                      {isCopied ? (
                        <>
                          <Check className="mr-1 h-3.5 w-3.5 text-emerald-600" />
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
              <div className="flex items-start space-x-3 rounded-xl border border-indigo-100 bg-indigo-50 p-3.5">
                <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
                <div className="text-xs leading-relaxed text-indigo-900">
                  <span className="font-semibold">Future Auto-Update Booster:</span> This update installs the secure{" "}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-indigo-800">
                    exec_migration
                  </code>{" "}
                  helper. Once applied, all future schema changes will happen{" "}
                  <strong>100% automatically</strong> in the background without needing manual updates ever again!
                </div>
              </div>

              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">
                  Follow these 2 steps to apply the update (~15 seconds):
                </p>
                <ol className="mb-3 list-inside list-decimal space-y-1 text-xs text-slate-600">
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
                  className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 cursor-pointer"
                >
                  {isCopied ? (
                    <>
                      <Check className="mr-1.5 h-4 w-4 text-emerald-300" />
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
                    className="inline-flex items-center rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
                  >
                    Open Supabase SQL Editor
                    <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>SQL PREVIEW</span>
                  <span className="text-[11px] font-normal text-slate-400">Read-only</span>
                </div>
                <div className="max-h-48 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-3.5">
                  <pre className="whitespace-pre font-mono text-xs text-emerald-400">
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
            className="inline-flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
          >
            Close
          </button>

          <button
            type="button"
            onClick={handleVerify}
            disabled={isVerifying}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {isVerifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-white" />
                <span>
                  {status.boosterAvailable ? "Applying Database Updates..." : "Verifying Database..."}
                </span>
              </>
            ) : status.boosterAvailable ? (
              <>
                <Sparkles className="h-4 w-4 text-amber-300" />
                <span>Apply Updates Automatically</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span>I&apos;ve Run the SQL (Verify &amp; Done)</span>
              </>
            )}
          </button>
        </AppDialogFooter>
      </AppDialog>
    </>
  );
}

