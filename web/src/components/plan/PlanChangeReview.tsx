"use client";

import { useId, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { SettingsCard } from "@/components/settings/SettingsPrimitives";
import { diffPlans } from "@/lib/plan/diff";
import { PLAN_LIMITS, type SearchPlan } from "@/lib/plan/types";
import { plainButton, primaryButton, quietButton } from "./buttons";
import { FieldLabel, planInput } from "./fields";
import { BriefDiff, DetailsDiff } from "./PlanDiff";

/** A suggested plan next to the one in use: before and after, as one decision. */
export function PlanChangeReview({
  before,
  after,
  request,
  busy,
  onApply,
  onRevise,
  onDiscard,
}: {
  before: SearchPlan;
  after: SearchPlan;
  /** What the user asked for, when they did. */
  request: string;
  busy: "apply" | "revise" | "discard" | null;
  onApply: () => void;
  onRevise: (text: string) => void;
  onDiscard: () => void;
}) {
  const id = useId();
  const [revision, setRevision] = useState<string | null>(null);
  const sections = diffPlans(before, after);
  const spinner = <Loader2 className="size-4 animate-spin" aria-hidden />;

  return (
    <SettingsCard className="space-y-5 border-primary-border">
      <div>
        <h2 className="text-base font-bold tracking-tight text-foreground">Your plan, before and after</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {request && <>You asked: “{request}”. </>}
          Searches keep using your current plan until you apply this.
        </p>
      </div>

      <section className="space-y-1.5">
        <h3 className="text-sm font-semibold text-foreground">What you&apos;re looking for</h3>
        <div className="rounded-xl bg-muted/50 p-4">
          <BriefDiff before={before.brief} after={after.brief} />
        </div>
      </section>

      <section className="space-y-2.5">
        <h3 className="text-sm font-semibold text-foreground">What changes in your search</h3>
        {sections.length > 0 ? <DetailsDiff sections={sections} /> : <p className="text-sm text-muted-foreground">Only the text above.</p>}
      </section>

      {revision === null ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryButton} disabled={busy !== null} onClick={onApply}>
            {busy === "apply" ? spinner : <Check className="size-4" aria-hidden />} Apply
          </button>
          <button type="button" className={plainButton} disabled={busy !== null} onClick={() => setRevision("")}>
            Not quite right
          </button>
          <button type="button" className={quietButton} disabled={busy !== null} onClick={onDiscard}>
            {busy === "discard" && spinner} Discard
          </button>
        </div>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (revision.trim()) onRevise(revision.trim());
          }}
        >
          <FieldLabel htmlFor={id}>What should be different?</FieldLabel>
          <textarea
            id={id}
            autoFocus
            rows={3}
            value={revision}
            maxLength={PLAN_LIMITS.request}
            disabled={busy !== null}
            onChange={(e) => setRevision(e.target.value)}
            className={`${planInput} resize-y py-2.5`}
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={primaryButton} disabled={busy !== null || !revision.trim()}>
              {busy === "revise" && spinner} Try again
            </button>
            <button type="button" className={quietButton} disabled={busy !== null} onClick={() => setRevision(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </SettingsCard>
  );
}
