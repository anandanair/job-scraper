"use client";

import { useId } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { SettingsCard } from "@/components/settings/SettingsPrimitives";
import { PLAN_LIMITS } from "@/lib/plan/types";
import { FieldLabel, planInput } from "./fields";

/** What the user wants in their own words, and the button that turns it into a plan. */
export function OwnWords({
  value,
  onChange,
  onDraft,
  drafting,
  hasPlan,
}: {
  value: string;
  onChange: (value: string) => void;
  onDraft: () => void;
  drafting: boolean;
  hasPlan: boolean;
}) {
  const id = useId();
  return (
    <SettingsCard className="space-y-3">
      <FieldLabel
        htmlFor={id}
        hint="Say it in your own words: the work, the place, the pay, and anything you won't accept. The AI turns it into the plan below."
      >
        What are you looking for?
      </FieldLabel>
      <textarea
        id={id}
        rows={4}
        value={value}
        maxLength={PLAN_LIMITS.ownWords}
        disabled={drafting}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. Ward nurse or clinic nurse in Leeds, day shifts only. I'd take care home work for now. At least £32,000 a year."
        className={`${planInput} resize-y py-3`}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onDraft}
          disabled={drafting}
          className={`inline-flex h-11 items-center gap-1.5 rounded-full px-5 text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer md:h-9 md:px-4 ${
            hasPlan
              ? "border border-border bg-card text-foreground hover:bg-muted"
              : "bg-primary text-primary-foreground hover:bg-primary/90"
          }`}
        >
          {drafting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {drafting ? "Making your plan…" : hasPlan ? "Make a new plan from this" : value.trim() ? "Make my plan" : "Make a plan from my resume"}
        </button>
        <span className="ml-auto text-xs tabular-nums text-subtle-foreground">
          {value.length}/{PLAN_LIMITS.ownWords}
        </span>
      </div>
      <p role="status" className={drafting ? "text-xs text-muted-foreground" : "sr-only"}>
        {drafting ? "Reading your words and resume. This can take up to a minute." : ""}
      </p>
    </SettingsCard>
  );
}
