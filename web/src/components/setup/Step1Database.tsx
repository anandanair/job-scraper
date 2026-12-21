"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { SetupStepLayout, setupCard, setupGhostButton, setupPrimaryButton, stepEyebrow } from "./SetupLayout";
import { useDemoMode } from "@/components/demo/DemoProvider";
import { RestoreBackupButton } from "@/components/data/RestoreBackupButton";
import { SupabaseConnectPanel } from "./SupabaseConnectPanel";
import { CheckCircle2, ArrowRight, Loader2, Check, ShieldCheck, HardDrive, Cloud, FlaskConical } from "lucide-react";

type DataChoice = "local" | "supabase";

interface Step1DatabaseProps {
  /** The chosen database is set up (core tables exist), local or Supabase. */
  supabaseConnected: boolean;
  connectedSupabaseUrl: string;
  connectedServiceRoleKey?: string;
  initialMissingTables?: string[];
  /** Database already chosen, or null before setup. */
  dbMode?: DataChoice | null;
  /** False on Vercel: only Supabase is offered. */
  localDbSupported?: boolean;
  onConnected: (url: string) => void;
  /** "On this computer" is set up and ready. */
  onLocalReady: () => void;
  onNextStep: () => void;
}

const DATA_CHOICES: { id: DataChoice; icon: typeof HardDrive; title: string; text: string }[] = [
  {
    id: "local",
    icon: HardDrive,
    title: "On this computer",
    text: "Your jobs and resumes stay on this computer. Nothing to sign up for.",
  },
  {
    id: "supabase",
    icon: Cloud,
    title: "Sync across devices",
    text: "Uses a free Supabase account. Use Shortlisted on more than one computer and run searches in the cloud.",
  },
];

export function Step1Database({
  supabaseConnected,
  connectedSupabaseUrl,
  connectedServiceRoleKey = "",
  initialMissingTables = [],
  dbMode = null,
  localDbSupported = true,
  onConnected,
  onLocalReady,
  onNextStep,
}: Step1DatabaseProps) {
  const hasInitialMissing = initialMissingTables.length > 0;
  const [choice, setChoice] = useState<DataChoice>(() =>
    !localDbSupported || dbMode === "supabase" || hasInitialMissing ? "supabase" : "local"
  );
  const [settingUpLocal, setSettingUpLocal] = useState(false);
  // supabaseConnected means "the chosen database is ready"; split it by mode.
  const localReady = supabaseConnected && dbMode === "local";
  const supabaseReady = supabaseConnected && dbMode !== "local";

  const handleUseLocal = async () => {
    if (localReady) {
      onNextStep();
      return;
    }
    setSettingUpLocal(true);
    const id = toast.loading("Setting up your data…");
    try {
      const res = await fetch("/api/setup/local", { method: "POST" });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error || "Your data could not be set up.");
      toast.success("Your data is ready", { id });
      onLocalReady();
    } catch (err) {
      toast.error("Couldn't set up your data", {
        id,
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSettingUpLocal(false);
    }
  };


  const showLocal = choice === "local";
  const { enableDemo, busy: demoBusy } = useDemoMode();

  return (
    <SetupStepLayout
      eyebrow={stepEyebrow(1)}
      title={localDbSupported ? "Where should Shortlisted keep your data?" : "Connect your database"}
      description={
        localDbSupported
          ? "Your jobs, resume and settings. Start on this computer right away."
          : "Shortlisted keeps your jobs, resume and settings in your own free Supabase database."
      }
      headerAside={
        (showLocal ? localReady : supabaseReady) ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-3 py-1 text-xs font-semibold text-success-soft-foreground">
            <CheckCircle2 className="size-3.5 text-success" /> Connected
          </span>
        ) : undefined
      }
      footer={
        <>
        {localDbSupported && (
          <button type="button" onClick={enableDemo} disabled={demoBusy} className={setupGhostButton}>
            <FlaskConical className="size-4" /> Try a demo first
          </button>
        )}
        {showLocal ? (
          <button
            type="button"
            onClick={handleUseLocal}
            disabled={settingUpLocal}
            className={`${setupPrimaryButton} ml-auto`}
          >
            {settingUpLocal ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Setting up…
              </>
            ) : (
              <>
                Continue <ArrowRight className="size-4" />
              </>
            )}
          </button>
        ) : supabaseReady ? (
          <button type="button" onClick={onNextStep} className={`${setupPrimaryButton} ml-auto`}>
            Continue <ArrowRight className="size-4" />
          </button>
        ) : (
          <p className="ml-auto text-xs text-muted-foreground">Connect a database above to continue.</p>
        )}
        </>
      }
    >
      {localDbSupported && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Where to keep your data">
          {DATA_CHOICES.map((opt) => {
            const on = choice === opt.id;
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={settingUpLocal}
                onClick={() => setChoice(opt.id)}
                className={`relative flex items-start gap-3 rounded-2xl border p-4 text-left transition-all disabled:opacity-60 ${
                  on
                    ? "border-primary bg-primary-soft/50 ring-2 ring-primary/20"
                    : "border-border/80 hover:border-border-strong hover:bg-muted/40"
                }`}
              >
                <span
                  className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                    on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  }`}
                >
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 pr-6">
                  <span className="block text-sm font-semibold text-foreground">{opt.title}</span>
                  <span className="block text-xs text-muted-foreground">{opt.text}</span>
                </span>
                {on && (
                  <span className="absolute right-3 top-3 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {showLocal && (
        <div className={`${setupCard} space-y-4 animate-card-enter`}>
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-success" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-foreground">
                {localReady ? "Your data is set up on this computer." : "Ready when you are."}
              </p>
              <p className="text-muted-foreground">
                Everything stays in a folder on this computer. Download a backup anytime from Settings → Data.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border/60 pt-4 text-sm text-muted-foreground">
            <span>Moving to a new computer?</span>
            <RestoreBackupButton
              disabled={settingUpLocal}
              className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline disabled:opacity-50 cursor-pointer"
            >
              Restore from a backup
            </RestoreBackupButton>
          </div>
        </div>
      )}

      {!showLocal && (
      <>
      <SupabaseConnectPanel
        purpose="setup"
        connectedSupabaseUrl={connectedSupabaseUrl}
        connectedServiceRoleKey={connectedServiceRoleKey}
        initialMissingTables={initialMissingTables}
        supabaseReady={supabaseReady}
        onConnected={(url) => {
          onConnected(url);
          onNextStep();
        }}
      />
      </>
      )}
    </SetupStepLayout>
  );
}
