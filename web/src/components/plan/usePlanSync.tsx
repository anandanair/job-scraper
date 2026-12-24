"use client";

import { useState, type ReactNode } from "react";
import { AppDialog, AppDialogBody, AppDialogFooter, AppDialogHeader } from "@/components/ui/app-dialog";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { needsSync } from "@/lib/plan/changed";
import { diffPlans } from "@/lib/plan/diff";
import type { SearchPlan } from "@/lib/plan/types";
import { plainButton, primaryButton } from "./buttons";
import { errorText, planRequest, samePlan } from "./client";
import { BriefDiff, DetailsDiff } from "./PlanDiff";

interface Review {
  edited: SearchPlan;
  synced: SearchPlan;
  clashes: string[];
  decide: (save: boolean) => void;
}

/**
 * Before saving edits: lets the AI make the brief and the details agree again, and shows what it
 * changed. `check` gives the plan to save, or null when the user wants to keep editing. Render
 * `dialog` somewhere.
 */
export function usePlanSync(): { check: (before: SearchPlan, edited: SearchPlan) => Promise<SearchPlan | null>; dialog: ReactNode } {
  const confirm = useConfirm();
  const [review, setReview] = useState<Review | null>(null);

  const check = async (before: SearchPlan, edited: SearchPlan): Promise<SearchPlan | null> => {
    if (!needsSync(before, edited)) return edited;
    let result: { plan: SearchPlan; clashes: string[] };
    try {
      result = await planRequest("/sync", "POST", { before, plan: edited });
    } catch (err) {
      const anyway = await confirm({
        title: "Save without checking?",
        description: `${errorText(err)} You can save anyway, but your description and the details below it may not say the same.`,
        tone: "warning",
        confirmLabel: "Save anyway",
        cancelLabel: "Keep editing",
      });
      return anyway ? edited : null;
    }
    const changed = result.plan.brief !== edited.brief || diffPlans(edited, result.plan).length > 0;
    if (!changed && result.clashes.length === 0) return samePlan(edited, result.plan) ? edited : result.plan;
    const save = await new Promise<boolean>((decide) => setReview({ edited, synced: result.plan, clashes: result.clashes, decide }));
    setReview(null);
    return save ? result.plan : null;
  };

  const details = review ? diffPlans(review.edited, review.synced) : [];
  const dialog = review && (
    <AppDialog open onOpenChange={(open) => !open && review.decide(false)} size="lg">
      <AppDialogHeader
        title={details.length || review.edited.brief !== review.synced.brief ? "Your plan follows your edits" : "Something doesn't match"}
        description="Your own edits stay as you made them. This is what else changes."
      />
      <AppDialogBody>
        <div className="space-y-5">
          {review.edited.brief !== review.synced.brief && (
            <section className="space-y-1.5">
              <h3 className="text-xs font-semibold text-muted-foreground">What you&apos;re looking for</h3>
              <BriefDiff before={review.edited.brief} after={review.synced.brief} />
            </section>
          )}
          {details.length > 0 && <DetailsDiff before={review.edited} after={review.synced} />}
          {review.clashes.length > 0 && (
            <section className="rounded-xl bg-warning-soft/60 p-3 text-sm text-foreground-secondary">
              <h3 className="font-semibold text-warning-soft-foreground">Still doesn&apos;t match</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {review.clashes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </AppDialogBody>
      <AppDialogFooter>
        <button type="button" className={plainButton} onClick={() => review.decide(false)}>
          Keep editing
        </button>
        <button type="button" className={primaryButton} onClick={() => review.decide(true)}>
          Save plan
        </button>
      </AppDialogFooter>
    </AppDialog>
  );

  return { check, dialog };
}
