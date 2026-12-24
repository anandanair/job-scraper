"use client";

import { AlertTriangle, Plus } from "lucide-react";
import type { InterviewRecap } from "@/lib/plan/interview/types";
import { ToggleRow } from "../fields";
import { plainButton } from "../buttons";

/** What the AI understood, for the user to check. */
export function Recap({
  recap,
  onChangeBasics,
  onAskAbout,
  dreamMode,
  onDreamMode,
}: {
  recap: InterviewRecap;
  onChangeBasics: () => void;
  onAskAbout: (topic: string) => void;
  /** Undefined when it's already on, or wouldn't help. */
  dreamMode?: boolean;
  onDreamMode: (on: boolean) => void;
}) {
  return (
    <div className="space-y-4">
      <p className="whitespace-pre-line rounded-2xl border border-border bg-card p-5 text-base leading-relaxed text-foreground shadow-xs">{recap.brief}</p>
      {recap.clashes.length > 0 && (
        <div className="space-y-3 rounded-2xl bg-warning-soft/60 p-4">
          <ul className="space-y-1.5 text-sm text-foreground">
            {recap.clashes.map((c) => (
              <li key={c} className="flex gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                <span className="min-w-0">{c}</span>
              </li>
            ))}
          </ul>
          <button type="button" className={plainButton} onClick={onChangeBasics}>
            Change the basics
          </button>
        </div>
      )}
      {recap.missing.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground-secondary">We didn&apos;t talk about these.</span> Choose one if it matters to you, and the AI asks about it.
          </p>
          <div className="flex flex-wrap gap-2">
            {recap.missing.map((topic) => (
              <button key={topic} type="button" className={`${plainButton} h-auto min-h-11 py-1.5 md:h-auto md:min-h-9`} onClick={() => onAskAbout(topic)}>
                <Plus className="size-3.5 shrink-0" aria-hidden /> {topic}
              </button>
            ))}
          </div>
        </div>
      )}
      {dreamMode !== undefined && (
        <ToggleRow
          checked={dreamMode}
          onChange={onDreamMode}
          label="Also look up each company"
          hint="You care about what the employer is like, and job posts rarely say. This checks reviews and news before scoring. It takes longer and uses a little more AI."
        />
      )}
    </div>
  );
}
