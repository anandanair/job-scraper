"use client";

import React, { useState } from "react";
import { BookMarked, ListChecks } from "lucide-react";
import type { ScreeningVault } from "@/types";
import { filledFacts } from "@/components/apply-kit/facts";
import { useAnswerLibrary } from "@/components/apply-kit/library";
import { SavedAnswersDialog, type SavedAnswersTab } from "@/components/apply-kit/SavedAnswersDialog";
import { SettingsCard, SettingsSectionHeader } from "./SettingsPrimitives";

interface SavedAnswersSettingsProps {
  vault: ScreeningVault;
  onSaveVault: (vault: ScreeningVault) => Promise<void>;
}

/** Settings → Saved Answers: opens the same dialog as the Apply Kit. */
export function SavedAnswersSettings({ vault, onSaveVault }: SavedAnswersSettingsProps) {
  const [tab, setTab] = useState<SavedAnswersTab | null>(null);
  const { entries, loading } = useAnswerLibrary();
  const facts = filledFacts(vault);

  const rows = [
    {
      id: "facts" as const,
      icon: ListChecks,
      title: "Facts",
      text: "Notice period, work rights, salary and the other things every form asks.",
      count: `${facts.length} of 6 filled in`,
    },
    {
      id: "library" as const,
      icon: BookMarked,
      title: "Saved Q&A",
      text: "Answers you saved from the Apply Kit. When a similar question comes up, the AI reuses them.",
      count: loading ? "Loading..." : `${entries.length} saved`,
    },
  ];

  return (
    <div className="space-y-5">
      <SettingsSectionHeader
        title="Saved Answers"
        description="What the AI knows about you when it answers application questions."
      />
      <SettingsCard className="p-0">
        <ul>
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-4 border-b border-border/70 px-5 py-4 last:border-b-0">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <r.icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{r.title}</p>
                <p className="text-xs text-muted-foreground">{r.text}</p>
                <p className="mt-0.5 text-[11px] text-subtle-foreground">{r.count}</p>
              </div>
              <button
                type="button"
                onClick={() => setTab(r.id)}
                className="h-9 shrink-0 rounded-full border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary hover:bg-surface-raised cursor-pointer"
              >
                Edit
              </button>
            </li>
          ))}
        </ul>
      </SettingsCard>
      <SavedAnswersDialog
        open={tab !== null}
        onOpenChange={(open) => !open && setTab(null)}
        initialTab={tab ?? "facts"}
        vault={vault}
        onSaveVault={onSaveVault}
      />
    </div>
  );
}
