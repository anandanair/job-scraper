"use client";

import { useId } from "react";
import { NEEDS_VISA, NO_VISA_NEEDED } from "@/lib/plan/types";
import { FieldLabel, planInput } from "./fields";

const OPTIONS = [NO_VISA_NEEDED, NEEDS_VISA];

/** Permission to work: two common answers, or the user's own words. */
export function WorkPermissionField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="space-y-2" role="group" aria-labelledby={id}>
      <FieldLabel id={id} hint="Optional. Jobs that rule you out don't count as good matches.">
        Permission to work there
      </FieldLabel>
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={value === o}
            onClick={() => onChange(value === o ? "" : o)}
            className={`inline-flex h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:h-8 md:px-3.5 md:text-xs md:font-semibold ${
              value === o ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted text-foreground-secondary hover:bg-surface-raised"
            }`}
          >
            {o}
          </button>
        ))}
      </div>
      <input
        type="text"
        aria-label="Permission to work, in your own words"
        value={OPTIONS.includes(value) ? "" : value}
        maxLength={300}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        placeholder="Or say it yourself, e.g. Work permit until 2028"
        className={`${planInput} h-11 md:h-10`}
      />
    </div>
  );
}
