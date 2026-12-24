"use client";

import { useState } from "react";
import { toast } from "sonner";
import { SettingsDisclosure } from "@/components/settings/SettingsPrimitives";
import { AppSelect } from "@/components/ui/app-select";
import type { LinkedInRelevanceStrictness, LinkedInSortBy } from "@/types";
import { FieldLabel } from "./fields";

export interface SearchOptionValues {
  linkedin_relevance_strictness: LinkedInRelevanceStrictness;
  linkedin_sort_by: LinkedInSortBy;
}

/** How strictly results are filtered. These belong to the app, not the plan, and save right away. */
export function SearchOptions({
  initial,
  onSaved,
}: {
  initial: SearchOptionValues;
  onSaved?: (changes: Partial<SearchOptionValues>) => void;
}) {
  const [values, setValues] = useState(initial);
  const [saving, setSaving] = useState(false);

  const save = async (changes: Partial<SearchOptionValues>) => {
    const before = values;
    setValues({ ...values, ...changes });
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error);
      onSaved?.(changes);
      toast.success("Saved");
    } catch (err) {
      setValues(before);
      toast.error((err instanceof Error && err.message) || "Couldn't save that. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsDisclosure label="Advanced options" hint="Saved right away">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <FieldLabel hint="How closely a title must match before the whole job post is read.">Title filter</FieldLabel>
          <AppSelect
            value={values.linkedin_relevance_strictness}
            onValueChange={(v) => void save({ linkedin_relevance_strictness: v as LinkedInRelevanceStrictness })}
            disabled={saving}
            aria-label="Title filter"
            options={[
              { value: "strict", label: "Strict", description: "Only direct matches" },
              { value: "balanced", label: "Balanced", description: "Recommended" },
              { value: "broad", label: "Broad", description: "Only drops clear mismatches" },
            ]}
          />
        </div>
        <div className="space-y-2">
          <FieldLabel hint="Which LinkedIn results are read first.">LinkedIn order</FieldLabel>
          <AppSelect
            value={values.linkedin_sort_by}
            onValueChange={(v) => void save({ linkedin_sort_by: v as LinkedInSortBy })}
            disabled={saving}
            aria-label="LinkedIn order"
            options={[
              { value: "relevance", label: "Most relevant" },
              { value: "recent", label: "Newest first" },
            ]}
          />
        </div>
      </div>
    </SettingsDisclosure>
  );
}
