"use client";

import { useId, useState } from "react";
import { FileText, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { SettingsCard } from "@/components/settings/SettingsPrimitives";
import { Checkbox } from "@/components/ui/checkbox";
import type { PlanChange } from "@/lib/plan/propose";
import { PLAN_LIMITS } from "@/lib/plan/types";
import { errorText, planRequest } from "./client";
import { FieldLabel, planInput } from "./fields";

const primaryButton =
  "inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 cursor-pointer md:h-9 md:px-4";
const plainButton =
  "inline-flex h-11 items-center gap-1.5 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-60 cursor-pointer md:h-9 md:px-4";

/**
 * Changes the AI suggests to an approved plan: the user picks which to take. They apply to the
 * saved plan, so they wait while there are unsaved edits.
 */
export function PlanChanges({
  changes,
  resumeChanged,
  hasUnsavedEdits,
  onChanged,
}: {
  changes: PlanChange[];
  resumeChanged: boolean;
  hasUnsavedEdits: boolean;
  /** Load the plan again: it, or its suggestions, changed. */
  onChanged: () => Promise<void>;
}) {
  const id = useId();
  const [request, setRequest] = useState("");
  const [busy, setBusy] = useState<"suggest" | "resume" | "apply" | "dismiss" | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const accepted = changes.filter((c) => !skipped.includes(c.id)).map((c) => c.id);

  const run = async (kind: NonNullable<typeof busy>, action: () => Promise<string>) => {
    if (hasUnsavedEdits) {
      toast("Save or discard your edits first.");
      return;
    }
    setBusy(kind);
    try {
      const message = await action();
      await onChanged();
      if (message) toast.success(message);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const suggest = (text: string) =>
    run(text ? "suggest" : "resume", async () => {
      const { changes: found } = await planRequest<{ changes: PlanChange[] }>("/changes", "POST", { request: text });
      setSkipped([]);
      if (found.length === 0) return text ? "Your plan already covers that." : "Your plan still fits your resume.";
      setRequest("");
      return "";
    });

  const resolve = (accept: string[]) =>
    run(accept.length ? "apply" : "dismiss", async () => {
      await planRequest("/changes", "PATCH", { accept });
      setSkipped([]);
      return accept.length ? "Plan updated" : "";
    });

  if (changes.length > 0) {
    return (
      <SettingsCard className="space-y-4 border-primary-border bg-primary-soft/30">
        <div>
          <h2 className="flex items-center gap-1.5 text-base font-bold text-foreground">
            <Sparkles className="size-4 text-primary" aria-hidden /> Suggested changes
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Keep the ones you agree with. Nothing changes until you do.</p>
        </div>
        <ul className="space-y-2">
          {changes.map((c) => (
            <li key={c.id}>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-card px-3.5 py-3">
                <Checkbox
                  className="mt-0.5"
                  checked={!skipped.includes(c.id)}
                  onCheckedChange={(on) => setSkipped(on ? skipped.filter((s) => s !== c.id) : [...skipped, c.id])}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-foreground">{c.label}</span>
                  {c.reason && <span className="mt-0.5 block text-xs text-muted-foreground">{c.reason}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryButton} disabled={busy !== null || accepted.length === 0} onClick={() => void resolve(accepted)}>
            {busy === "apply" && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {accepted.length === changes.length ? "Accept all" : `Accept ${accepted.length}`}
          </button>
          <button type="button" className={plainButton} disabled={busy !== null} onClick={() => void resolve([])}>
            {busy === "dismiss" && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Reject all
          </button>
        </div>
      </SettingsCard>
    );
  }

  return (
    <>
      {resumeChanged && (
        <SettingsCard className="flex flex-wrap items-center justify-between gap-3 border-info-border bg-info-soft/40">
          <p className="flex items-center gap-2 text-sm text-foreground">
            <FileText className="size-4 shrink-0 text-info" aria-hidden />
            Your resume changed since you approved this plan.
          </p>
          <button type="button" className={plainButton} disabled={busy !== null} onClick={() => void suggest("")}>
            {busy === "resume" && <Loader2 className="size-4 animate-spin" aria-hidden />}
            See suggested changes
          </button>
        </SettingsCard>
      )}
      <SettingsCard>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (request.trim()) void suggest(request.trim());
          }}
        >
          <FieldLabel htmlFor={id} hint="The AI suggests changes to your plan and you choose which to keep.">
            Want something different?
          </FieldLabel>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id={id}
              type="text"
              value={request}
              maxLength={PLAN_LIMITS.ownWords}
              enterKeyHint="send"
              autoComplete="off"
              onChange={(e) => setRequest(e.target.value)}
              placeholder="e.g. Also look for part-time teaching work"
              className={`${planInput} h-11 md:h-9`}
            />
            <button type="submit" className={`${plainButton} shrink-0 justify-center`} disabled={busy !== null || !request.trim()}>
              {busy === "suggest" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
              Suggest changes
            </button>
          </div>
        </form>
      </SettingsCard>
    </>
  );
}
