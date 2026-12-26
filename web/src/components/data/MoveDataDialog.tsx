"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cloud,
  ExternalLink,
  HardDrive,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { AppDialog, AppDialogBody, AppDialogFooter, AppDialogHeader } from "@/components/ui/app-dialog";
import { SupabaseConnectPanel } from "@/components/setup/SupabaseConnectPanel";

/**
 * Settings → Data: move all data to Supabase, or from Supabase to this computer.
 * Steps: pick the Supabase project (to Supabase only) → confirm → progress → done or failed.
 * The server does the work (lib/db/move); this dialog only starts it and polls its status.
 */

export type MoveDirection = "to-supabase" | "to-local";

interface MoveSummary {
  jobs: number;
  resumes: number;
  total: number;
}

interface MoveCheck {
  problem: string | null;
  source: MoveSummary | null;
  dest: MoveSummary | null;
  destHasData: boolean;
  targetHost: string | null;
  previousSupabase: { host: string } | null;
  automationMode: string | null;
}

interface MoveStatus {
  state: "checking" | "backing-up" | "copying" | "switching" | "done" | "failed";
  table: string | null;
  phase: "clearing" | "copying" | "verifying" | null;
  done: number;
  total: number;
  error: string | null;
  warnings: string[];
  backupPath: string | null;
  githubActionsUrl: string | null;
}

type Step = "target" | "connect" | "confirm" | "running" | "done" | "failed";

const TABLE_LABELS: Record<string, string> = {
  app_settings: "settings",
  base_resume: "your resume",
  resume_style_settings: "resume styles",
  linkedin_geo_locations: "locations",
  customized_resumes: "tailored resumes",
  jobs: "jobs",
  answer_library: "saved answers",
  cover_letters: "cover letters",
  job_screening_questions: "application questions",
  job_interview_prep: "interview prep",
  company_profiles: "company profiles",
  automation_runs: "run history",
};

const primaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 disabled:pointer-events-none cursor-pointer";
const secondaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 disabled:pointer-events-none cursor-pointer";

function plural(n: number, word: string): string {
  return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
}

function progressText(status: MoveStatus): string {
  if (status.state === "checking") return "Getting ready…";
  if (status.state === "backing-up") return "Backing up the data already on this computer…";
  if (status.state === "switching") return "Switching Shortlisted over…";
  const label = (status.table && TABLE_LABELS[status.table]) || status.table || "data";
  if (status.phase === "clearing") return "Making room for your data…";
  if (status.phase === "verifying") return `Checking ${label}…`;
  return status.total > 0
    ? `Copying ${label}: ${status.done.toLocaleString()} of ${status.total.toLocaleString()}`
    : `Copying ${label}…`;
}

async function postJson<T>(url: string, body: unknown): Promise<{ ok: boolean; data: T & { error?: string } }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  return { ok: res.ok, data };
}

interface MoveDataDialogProps {
  open: boolean;
  direction: MoveDirection;
  onOpenChange: (open: boolean) => void;
}

export function MoveDataDialog({ open, direction, onOpenChange }: MoveDataDialogProps) {
  const toSupabase = direction === "to-supabase";
  const [step, setStep] = useState<Step>(toSupabase ? "target" : "confirm");
  const [previousHost, setPreviousHost] = useState<string | null>(null);
  const [usePrevious, setUsePrevious] = useState(false);
  const [check, setCheck] = useState<MoveCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<MoveStatus | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
  };

  const runCheck = useCallback(
    async (previous: boolean) => {
      setChecking(true);
      setCheck(null);
      try {
        const { data } = await postJson<MoveCheck>("/api/data/move/check", { direction, usePrevious: previous });
        const result = data as Partial<MoveCheck> & { error?: string };
        setCheck(
          result.problem !== undefined
            ? (result as MoveCheck)
            : { ...emptyCheck(), problem: result.error || "The check failed." }
        );
      } catch (err) {
        setCheck({ ...emptyCheck(), problem: err instanceof Error ? err.message : String(err) });
      } finally {
        setChecking(false);
      }
    },
    [direction]
  );

  // Reset each time the dialog opens; find the previous Supabase project for "to Supabase".
  useEffect(() => {
    if (!open) return;
    stopPolling();
    setStatus(null);
    setStartError(null);
    setCheck(null);
    setUsePrevious(false);
    if (toSupabase) {
      setStep("target");
      setPreviousHost(null);
      postJson<MoveCheck>("/api/data/move/check", { direction, usePrevious: true })
        .then(({ data }) => {
          const host = data.previousSupabase?.host ?? null;
          setPreviousHost(host);
          if (!host) setStep("connect");
        })
        .catch(() => setStep("connect"));
    } else {
      setStep("confirm");
      void runCheck(false);
    }
    return stopPolling;
  }, [open, direction, toSupabase, runCheck]);

  const goConfirm = (previous: boolean) => {
    setUsePrevious(previous);
    setStep("confirm");
    void runCheck(previous);
  };

  const poll = useCallback(async () => {
    try {
      const res = await fetch("/api/data/move", { cache: "no-store" });
      const data = (await res.json()) as MoveStatus | null;
      if (!data) return;
      setStatus(data);
      if (data.state === "done" || data.state === "failed") {
        stopPolling();
        setStep(data.state);
      }
    } catch {
      // Try again on the next tick.
    }
  }, []);

  const start = async () => {
    if (step === "running") return;
    setStartError(null);
    // Show progress right away: the server checks both databases again before it starts,
    // which can take a few seconds, and the button must not stay clickable meanwhile.
    setStatus(startingStatus());
    setStep("running");
    try {
      const { ok, data } = await postJson<MoveStatus>("/api/data/move", { direction, usePrevious });
      if (!ok) {
        setStartError(data.error || "The move couldn't start.");
        setStep("confirm");
        return;
      }
      setStatus(data);
      stopPolling();
      pollRef.current = setInterval(poll, 1000);
    } catch (err) {
      setStartError(err instanceof Error ? err.message : String(err));
      setStep("confirm");
    }
  };

  const running = step === "running";
  const destName = toSupabase ? "Supabase" : "this computer";
  const sourceName = toSupabase ? "this computer" : "Supabase";

  return (
    <AppDialog open={open} onOpenChange={onOpenChange} size={step === "connect" ? "2xl" : "lg"} dismissible={!running}>
      <AppDialogHeader
        title={toSupabase ? "Move your data to Supabase" : "Move your data to this computer"}
        description={
          toSupabase
            ? "Copies everything to your Supabase project and switches Shortlisted to it. The copy on this computer stays as it is."
            : "Copies everything to this computer and switches Shortlisted to it. Your Supabase project stays as it is."
        }
        icon={toSupabase ? <Cloud className="size-5" /> : <HardDrive className="size-5" />}
        tone="brand"
      />
      <AppDialogBody>
        {step === "target" && (
          <div className="space-y-3">
            {previousHost === null ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Looking for your Supabase project…
              </p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => goConfirm(true)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-primary bg-primary-soft/50 p-4 text-left ring-2 ring-primary/20 transition-colors hover:bg-primary-soft cursor-pointer"
                >
                  <Cloud className="size-5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground">Use your previous project</span>
                    <span className="block truncate text-xs text-muted-foreground">{previousHost}</span>
                  </span>
                  <ArrowRight className="size-4 text-primary" />
                </button>
                <button
                  type="button"
                  onClick={() => setStep("connect")}
                  className="text-sm font-semibold text-primary underline-offset-4 hover:underline cursor-pointer"
                >
                  Connect a different project
                </button>
              </>
            )}
          </div>
        )}

        {step === "connect" && <SupabaseConnectPanel purpose="move" onConnected={() => goConfirm(false)} />}

        {step === "confirm" && (
          <div className="space-y-4">
            {checking || !check ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Checking both databases…
              </p>
            ) : check.problem ? (
              <div className="flex items-start gap-3 rounded-2xl border border-danger-border bg-danger-soft/60 p-4 text-sm text-danger-soft-foreground">
                <XCircle className="mt-0.5 size-5 shrink-0 text-danger" />
                <p>{check.problem}</p>
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-border bg-card p-4 text-sm">
                  <p className="font-semibold text-foreground">
                    Moving {plural(check.source?.jobs ?? 0, "job")} and{" "}
                    {plural(check.source?.resumes ?? 0, "tailored resume")}, plus your settings and history.
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    From {sourceName} to {check.targetHost ?? destName}. It usually takes under a minute.
                  </p>
                </div>
                {check.destHasData && (
                  <div className="flex items-start gap-3 rounded-2xl border border-warning-border bg-warning-soft p-4 text-sm text-warning-soft-foreground">
                    <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" />
                    <div className="space-y-1">
                      <p className="font-semibold">
                        {toSupabase ? "This Supabase project" : "This computer"} already has{" "}
                        {plural(check.dest?.jobs ?? 0, "job")} and {plural(check.dest?.total ?? 0, "row")} in all.
                      </p>
                      <p>
                        They&apos;ll be replaced with the data you&apos;re moving.
                        {!toSupabase && " A backup of them is saved first."}
                      </p>
                    </div>
                  </div>
                )}
                {!toSupabase && check.automationMode === "github" && (
                  <p className="text-xs text-muted-foreground">
                    Shortlisted looks for jobs on GitHub, which can&apos;t reach this computer. It will look from here
                    instead, a little every hour.
                  </p>
                )}
                {startError && <p className="text-sm text-danger">{startError}</p>}
              </>
            )}
          </div>
        )}

        {running && status && (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Loader2 className="size-4 animate-spin text-primary" /> {progressText(status)}
            </p>
            {status.phase === "copying" && status.total > 0 && (
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${Math.min(100, Math.round((status.done / status.total) * 100))}%` }}
                />
              </div>
            )}
            <p className="text-xs text-muted-foreground">Keep Shortlisted open until this finishes.</p>
          </div>
        )}

        {step === "done" && status && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl border border-success-border bg-success-soft/60 p-4 text-sm text-success-soft-foreground">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
              <div className="space-y-1">
                <p className="font-semibold">Your data is now {toSupabase ? "in Supabase" : "on this computer"}.</p>
                <p>Reload Shortlisted to start using it.</p>
              </div>
            </div>
            {!toSupabase && (
              <p className="text-sm text-muted-foreground">
                Cloud runs on GitHub are turned off.
                {status.githubActionsUrl && (
                  <>
                    {" "}If your fork hasn&apos;t picked up this update yet, turn its workflows off in{" "}
                    <a
                      href={status.githubActionsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      GitHub Actions <ExternalLink className="size-3" />
                    </a>
                    .
                  </>
                )}
              </p>
            )}
            {status.backupPath && (
              <p className="text-xs text-muted-foreground">
                The data that was on this computer before is saved in <code className="break-all">{status.backupPath}</code>.
              </p>
            )}
            {status.warnings.map((w) => (
              <p key={w} className="flex items-start gap-2 text-xs text-warning-soft-foreground">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" /> {w}
              </p>
            ))}
          </div>
        )}

        {step === "failed" && status && (
          <div className="flex items-start gap-3 rounded-2xl border border-danger-border bg-danger-soft/60 p-4 text-sm text-danger-soft-foreground">
            <XCircle className="mt-0.5 size-5 shrink-0 text-danger" />
            <div className="space-y-1">
              <p className="font-semibold">The move didn&apos;t finish.</p>
              <p>{status.error}</p>
              <p>Nothing changed: Shortlisted still uses {sourceName}.</p>
            </div>
          </div>
        )}
      </AppDialogBody>

      {step !== "connect" && step !== "target" && (
        <AppDialogFooter>
          {step === "confirm" && (
            <>
              <button type="button" onClick={() => onOpenChange(false)} className={secondaryButton}>
                Cancel
              </button>
              <button
                type="button"
                onClick={start}
                disabled={checking || !check || Boolean(check.problem)}
                className={primaryButton}
              >
                {check?.destHasData ? "Replace and move" : "Move my data"} <ArrowRight className="size-4" />
              </button>
            </>
          )}
          {running && (
            <button type="button" disabled className={primaryButton}>
              <Loader2 className="size-4 animate-spin" /> Moving…
            </button>
          )}
          {step === "done" && (
            <button type="button" onClick={() => window.location.reload()} className={primaryButton}>
              <RefreshCw className="size-4" /> Reload Shortlisted
            </button>
          )}
          {step === "failed" && (
            <>
              <button type="button" onClick={() => onOpenChange(false)} className={secondaryButton}>
                Close
              </button>
              <button type="button" onClick={() => goConfirm(usePrevious)} className={primaryButton}>
                Try again
              </button>
            </>
          )}
        </AppDialogFooter>
      )}
    </AppDialog>
  );
}

function startingStatus(): MoveStatus {
  return {
    state: "checking",
    table: null,
    phase: null,
    done: 0,
    total: 0,
    error: null,
    warnings: [],
    backupPath: null,
    githubActionsUrl: null,
  };
}

function emptyCheck(): MoveCheck {
  return {
    problem: null,
    source: null,
    dest: null,
    destHasData: false,
    targetHost: null,
    previousSupabase: null,
    automationMode: null,
  };
}
