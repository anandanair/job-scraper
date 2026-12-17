"use client";

import React, { useState } from "react";
import { BookMarked } from "lucide-react";
import { toast } from "sonner";
import type { ScreeningVault } from "@/types";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
  AppDialogSubHeader,
} from "@/components/ui/app-dialog";
import { segmentItem, segmentTrack } from "@/components/shared/surfaces";
import { FACT_FIELDS } from "./facts";
import { LibraryList } from "./LibraryList";

export type SavedAnswersTab = "facts" | "library";

const inputClass =
  "h-9 w-full rounded-xl border border-input bg-card px-3 text-xs text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30";

interface SavedAnswersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vault: ScreeningVault;
  onSaveVault: (vault: ScreeningVault) => Promise<void>;
  initialTab?: SavedAnswersTab;
}

/**
 * Saved answers: the fixed facts every form asks for, plus the library of reusable Q&As.
 * Self-contained so any page can open it (Apply Kit, Settings).
 */
export function SavedAnswersDialog({
  open,
  onOpenChange,
  vault,
  onSaveVault,
  initialTab = "facts",
}: SavedAnswersDialogProps) {
  const [draft, setDraft] = useState<ScreeningVault>(vault);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<SavedAnswersTab>(initialTab);

  // Start from the saved values each time the dialog opens.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(vault);
      setTab(initialTab);
    }
  }

  const dirty = FACT_FIELDS.some(
    (f) => (draft[f.key] || "") !== (vault[f.key] || ""),
  );

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    try {
      await onSaveVault(draft);
      toast.success("Saved answers updated");
      onOpenChange(false);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn't save your answers",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      dismissible={!saving}
    >
      <AppDialogHeader
        icon={<BookMarked className="size-4" />}
        tone="brand"
        title="Saved answers"
        description="Facts every form asks for, and answers you've saved to reuse. The AI reads both when it writes."
      />
      <AppDialogSubHeader>
        <div className={segmentTrack} role="tablist">
          {(
            [
              { id: "facts", label: "Facts" },
              { id: "library", label: "Saved Q&A" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={segmentItem(tab === t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </AppDialogSubHeader>
      <AppDialogBody className="min-h-[50dvh]">
        {tab === "library" ? (
          <LibraryList />
        ) : (
          <form
            id="saved-facts-form"
            onSubmit={save}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            {FACT_FIELDS.map((f) => (
              <label key={f.key} className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-muted-foreground">
                  {f.label}
                </span>
                <input
                  type="text"
                  value={draft[f.key] || ""}
                  placeholder={f.placeholder}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, [f.key]: e.target.value }))
                  }
                  className={inputClass}
                />
              </label>
            ))}
          </form>
        )}
      </AppDialogBody>
      {tab === "facts" && (
        <AppDialogFooter>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="h-9 rounded-full px-4 text-xs font-semibold text-muted-foreground hover:bg-surface-raised hover:text-foreground cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="saved-facts-form"
            disabled={saving || !dirty}
            className="h-9 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </AppDialogFooter>
      )}
    </AppDialog>
  );
}
