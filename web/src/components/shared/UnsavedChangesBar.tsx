"use client";

import React from "react";
import { RotateCcw, Save, RefreshCw } from "lucide-react";

interface UnsavedChangesBarProps {
  isDirty: boolean;
  isSaving: boolean;
  onReset: () => void;
  onSave: () => void;
  /** Stacking order; raise it when shown over a full-screen view. */
  zClass?: string;
}

export function UnsavedChangesBar({
  isDirty,
  isSaving,
  onReset,
  onSave,
  zClass = "z-40",
}: UnsavedChangesBarProps) {
  if (!isDirty && !isSaving) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Unsaved changes"
      className={`fixed bottom-[calc(var(--phone-bottom)+1.25rem)] left-1/2 ${zClass} w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 rounded-2xl border border-border-strong bg-card/95 px-4 py-2.5 shadow-xl backdrop-blur-md`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-warning animate-pulse" aria-hidden />
          <span className="text-xs sm:text-sm font-semibold text-foreground">
            Unsaved changes
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="size-3.5" />
            <span>Discard</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={onSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-1.5 text-xs sm:text-sm font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isSaving ? (
              <>
                <RefreshCw className="size-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="size-3.5" />
                <span>Save changes</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
