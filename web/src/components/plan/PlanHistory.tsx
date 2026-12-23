"use client";

import { useState } from "react";
import { Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { SettingsDisclosure } from "@/components/settings/SettingsPrimitives";
import { ORIGIN_LABELS } from "@/lib/plan/labels";
import type { PlanVersion } from "@/lib/plan/store";
import { errorText, planRequest } from "./client";

const dateFormat: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" };

/** Earlier versions of the plan. Bringing one back makes a new version, so nothing is lost. */
export function PlanHistory({
  history,
  hasUnsavedEdits,
  onChanged,
}: {
  history: PlanVersion[];
  hasUnsavedEdits: boolean;
  onChanged: () => Promise<void>;
}) {
  const [restoring, setRestoring] = useState<number | null>(null);
  if (history.length < 2) return null;

  const restore = async (version: number) => {
    if (hasUnsavedEdits) {
      toast("Save or discard your edits first.");
      return;
    }
    setRestoring(version);
    try {
      await planRequest("/undo", "POST", { version });
      await onChanged();
      toast.success(`Version ${version} is back`);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setRestoring(null);
    }
  };

  return (
    <SettingsDisclosure label="Earlier versions" hint={`${history.length} saved`}>
      <ul className="divide-y divide-border">
        {history.map((v) => (
          <li key={v.version} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">
                Version {v.version} · {ORIGIN_LABELS[v.origin]}
              </p>
              {v.approvedAt && (
                // The server may be in another time zone or language.
                <p className="text-xs text-muted-foreground" suppressHydrationWarning>
                  {new Date(v.approvedAt).toLocaleString(undefined, dateFormat)}
                </p>
              )}
            </div>
            {v.active ? (
              <span className="shrink-0 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success-soft-foreground">In use</span>
            ) : (
              <button
                type="button"
                disabled={restoring !== null}
                onClick={() => void restore(v.version)}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-60 cursor-pointer md:h-8"
              >
                {restoring === v.version ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Undo2 className="size-3.5" aria-hidden />}
                Bring back
              </button>
            )}
          </li>
        ))}
      </ul>
    </SettingsDisclosure>
  );
}
