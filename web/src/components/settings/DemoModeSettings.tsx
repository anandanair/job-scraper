"use client";

import React, { useEffect, useState } from "react";
import { FlaskConical, LogOut, RotateCcw } from "lucide-react";
import { useDemoMode } from "@/components/demo/DemoProvider";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { SettingsCard, SettingsSectionHeader } from "./SettingsPrimitives";

const actionButton =
  "inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 disabled:pointer-events-none cursor-pointer";
const primaryButton =
  "inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 disabled:pointer-events-none cursor-pointer";

/** Settings → Demo mode: show the app with sample data instead of your own. */
export function DemoModeSettings() {
  const { isDemo, busy, enableDemo, exitDemo, resetDemo } = useDemoMode();
  const confirm = useConfirm();
  const [available, setAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/demo", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { available?: boolean }) => setAvailable(Boolean(data.available)))
      .catch(() => setAvailable(false));
  }, []);

  const onReset = async () => {
    const ok = await confirm({
      title: "Reset the sample data?",
      description: "Everything you changed in the demo goes back to how it started. Your own data isn't affected.",
      confirmLabel: "Reset",
    });
    if (ok) await resetDemo();
  };

  return (
    <div className="space-y-5">
      <SettingsSectionHeader
        title="Demo mode"
        description="Show Shortlisted with sample data instead of your own."
      />

      <SettingsCard className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info">
            <FlaskConical className="size-4" />
          </span>
          <div className="min-w-0 flex-1 space-y-1.5 text-sm">
            <p className="font-semibold text-foreground">{isDemo ? "Demo mode is on" : "Show sample data"}</p>
            <p className="text-muted-foreground">
              Handy for screenshots, tutorials or showing the app to someone. You&apos;ll see a made-up
              person with sample jobs, resumes and applications. Your own data stays hidden and untouched.
            </p>
            <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
              <li>Everything works: you can apply, edit and try things out. Reset puts it all back.</li>
              <li>AI features use your own AI settings, so they use your usual AI credits.</li>
              <li>Automatic job searches, backups and updates are turned off while you&apos;re in the demo.</li>
              <li>Only this browser window is in demo mode. Your scheduled job searches keep running on your own data.</li>
            </ul>
          </div>
        </div>

        {available === false ? (
          <p className="rounded-xl bg-muted px-3.5 py-2.5 text-xs text-muted-foreground">
            Demo mode needs the desktop app or a copy running on your computer. It isn&apos;t available on a cloud deployment.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {isDemo ? (
              <>
                <button type="button" onClick={exitDemo} disabled={busy} className={primaryButton}>
                  <LogOut className="size-3.5" />
                  Exit demo
                </button>
                <button type="button" onClick={onReset} disabled={busy} className={actionButton}>
                  <RotateCcw className="size-3.5" />
                  Reset sample data
                </button>
              </>
            ) : (
              <button type="button" onClick={enableDemo} disabled={busy || available === null} className={primaryButton}>
                <FlaskConical className="size-3.5" />
                Turn on demo mode
              </button>
            )}
          </div>
        )}
      </SettingsCard>

      <p className="text-xs text-muted-foreground">
        Tip: add <code className="rounded bg-muted px-1 py-0.5">?capture=1</code> to any page address to hide the demo bar
        in that tab for clean screenshots. Use <code className="rounded bg-muted px-1 py-0.5">?capture=0</code> to show it again.
      </p>
    </div>
  );
}
