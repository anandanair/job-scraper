"use client";

import React from "react";
import { FlaskConical } from "lucide-react";
import { useDemoMode } from "./DemoProvider";

/**
 * In demo mode, shows its children but turns off every button and field inside (a disabled
 * fieldset), with a short note on why. Used for controls that act on the user's real setup.
 */
export function DemoLock({ note, children }: { note: string; children: React.ReactNode }) {
  const { isDemo } = useDemoMode();
  if (!isDemo) return <>{children}</>;
  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 rounded-xl border border-info-border bg-info-soft px-3.5 py-2.5 text-xs text-info-soft-foreground">
        <FlaskConical className="mt-0.5 size-3.5 shrink-0" />
        <span>{note}</span>
      </p>
      <fieldset disabled className="min-w-0 opacity-70">
        {children}
      </fieldset>
    </div>
  );
}
