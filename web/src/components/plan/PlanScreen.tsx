"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import FindJobsButton from "@/components/phone/FindJobsButton";
import { SettingsCard, SettingsSectionHeader } from "@/components/settings/SettingsPrimitives";
import { UnsavedChangesBar } from "@/components/shared/UnsavedChangesBar";
import { useConfirm } from "@/components/ui/confirm-dialog";
import type { PlanView } from "@/lib/plan/service";
import type { SearchPlan } from "@/lib/plan/types";
import { planProblems } from "@/lib/plan/validate";
import { errorText, loadPlanView, planRequest, samePlan } from "./client";
import { OwnWords } from "./OwnWords";
import { PlanChanges } from "./PlanChanges";
import { PlanEditor } from "./PlanEditor";
import { PlanHistory } from "./PlanHistory";
import { SearchOptions, type SearchOptionValues } from "./SearchOptions";
import { usePlanDraftSaving } from "./usePlanDraftSaving";

const DESCRIPTIONS: Record<PlanView["status"], string> = {
  review: "Look this over and change anything that's wrong. Daily searches wait until you approve it.",
  active: "Every search and every score follows this plan.",
  update_pending: "Your plan shows up here once your database is updated.",
  error: "Your plan couldn't be loaded.",
};

interface PlanScreenProps {
  initialView: PlanView;
  searchOptions: SearchOptionValues;
  onSearchOptionsSaved?: (changes: Partial<SearchOptionValues>) => void;
  /** Shown as a Settings tab, which brings its own page title and scrolling. */
  embedded?: boolean;
}

/**
 * The search plan. It's a Settings tab; on its own page (/plan) it's only the first review that
 * searching waits for.
 */
export default function PlanScreen({ initialView, searchOptions, onSearchOptionsSaved, embedded = false }: PlanScreenProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const top = useRef<HTMLDivElement>(null);
  // Decided on arrival, so approving here doesn't move the page away from its own confirmation.
  const [belongsInSettings] = useState(() => !embedded && initialView.status === "active");
  const [view, setView] = useState(initialView);
  const [plan, setPlan] = useState<SearchPlan>(initialView.plan);
  /** Grows when the plan is replaced as a whole, so the form's half-typed fields start over. */
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState<"draft" | "save" | "reload" | null>(null);
  const [justApproved, setJustApproved] = useState(false);

  const reviewing = view.status === "review";
  const isDirty = !samePlan(plan, view.plan);
  const [problem] = planProblems(plan);
  const settleDraft = usePlanDraftSaving(plan, view.plan, reviewing && busy === null);

  useEffect(() => {
    if (belongsInSettings) router.replace("/settings?tab=plan");
  }, [belongsInSettings, router]);

  const replacePlan = (next: SearchPlan) => {
    setPlan(next);
    setRevision((n) => n + 1);
  };

  const reload = async () => {
    const next = await loadPlanView();
    setView(next);
    replacePlan(next.plan);
  };

  const retry = async () => {
    setBusy("reload");
    try {
      await reload();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const draft = async () => {
    const editedByHand = !samePlan({ ...plan, ownWords: "" }, { ...view.plan, ownWords: "" });
    if (
      editedByHand &&
      !(await confirm({
        title: "Replace your edits?",
        description: "A new plan replaces the kinds of work and search words you changed here.",
        tone: "warning",
        confirmLabel: "Make a new plan",
        cancelLabel: "Keep my edits",
      }))
    ) {
      return;
    }
    setBusy("draft");
    try {
      await settleDraft();
      const result = await planRequest<{ plan: SearchPlan; source: "ai" | "rules" }>("/draft", "POST", { words: plan.ownWords, plan });
      // While reviewing, the server already saved it. An approved plan only changes on Save.
      if (reviewing) setView({ ...view, plan: result.plan, saved: true });
      replacePlan(result.plan);
      if (result.source === "rules") {
        toast.warning("The AI couldn't help just now", { description: "Your kinds of work stayed as they were. Edit them below, or try again." });
      } else if (!reviewing) {
        toast.success("New plan ready", { description: "Look it over, then save it." });
      }
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (problem) {
      toast.error(problem);
      return;
    }
    setBusy("save");
    try {
      await settleDraft();
      const saved = await planRequest<{ plan: SearchPlan; version: number }>("", "POST", { plan, version: view.version });
      // Even if loading the history fails, the plan itself is saved.
      const next = await loadPlanView().catch(() => ({ ...view, status: "active" as const, ...saved }));
      setView(next);
      replacePlan(next.plan);
      if (reviewing) {
        setJustApproved(true);
        top.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        router.refresh(); // other pages were redirecting here until now
      } else {
        toast.success("Plan saved", { description: "The next search uses it." });
      }
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const showsPlan = view.status === "review" || view.status === "active";

  if (belongsInSettings) return null;

  return (
    <div ref={top} className={embedded ? "space-y-4" : "mx-auto flex h-full min-h-0 w-full max-w-4xl flex-col px-1 sm:px-3"}>
      {embedded ? (
        <SettingsSectionHeader title="Search plan" description={DESCRIPTIONS[view.status]} />
      ) : (
        <header className="shrink-0 border-b border-border/70 pb-3.5 sm:pt-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">How I&apos;ll search for you</h1>
          <p className="mt-1 text-sm text-muted-foreground">{DESCRIPTIONS[view.status]}</p>
        </header>
      )}

      <div
        className={`${embedded ? "" : "min-h-0 flex-1 overflow-y-auto overscroll-contain py-4"} ${showsPlan && !reviewing && isDirty ? "pb-24" : ""}`}
      >
        {!showsPlan ? (
          <SettingsCard className="mx-auto max-w-lg space-y-4 text-center">
            <p className="text-sm text-foreground-secondary">
              {view.status === "update_pending"
                ? "Shortlisted needs to update your database first. Follow the message at the top of the app on your computer, then come back here."
                : "Your database didn't answer. Your plan is safe. Check your connection and try again."}
            </p>
            <button
              type="button"
              onClick={() => void retry()}
              disabled={busy !== null}
              className="inline-flex h-11 items-center gap-1.5 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`size-4 ${busy === "reload" ? "animate-spin" : ""}`} aria-hidden /> Try again
            </button>
          </SettingsCard>
        ) : (
          <div className="space-y-5">
            {justApproved && (
              <SettingsCard className="flex flex-wrap items-center justify-between gap-4 border-success-border bg-success-soft/50">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
                  <div>
                    <p className="text-sm font-semibold text-foreground">Your plan is approved</p>
                    <p className="text-sm text-muted-foreground">Daily searches use it from now on. You can also look for jobs right away.</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <FindJobsButton />
                  <Link href="/" className="inline-flex h-12 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
                    Go to Home <ArrowRight className="size-4" aria-hidden />
                  </Link>
                </div>
              </SettingsCard>
            )}

            {view.status === "active" && (
              <PlanChanges changes={view.changes} resumeChanged={view.resumeChanged} hasUnsavedEdits={isDirty} onChanged={reload} />
            )}

            <OwnWords
              value={plan.ownWords}
              onChange={(ownWords) => setPlan({ ...plan, ownWords })}
              onDraft={() => void draft()}
              drafting={busy === "draft"}
              hasPlan={plan.directions.length > 0}
            />

            <div inert={busy === "draft"} className={busy === "draft" ? "opacity-50 transition-opacity" : ""}>
              <PlanEditor key={revision} plan={plan} onChange={setPlan} />
            </div>

            <SearchOptions initial={searchOptions} onSaved={onSearchOptionsSaved} />
            <PlanHistory history={view.history} hasUnsavedEdits={isDirty} onChanged={reload} />
          </div>
        )}
      </div>

      {reviewing && (
        <footer
          className={`flex shrink-0 flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-border/70 py-3 ${embedded ? "sticky bottom-0 bg-background" : ""}`}
        >
          {problem && <p className="mr-auto text-sm text-muted-foreground">{problem}</p>}
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy !== null}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 cursor-pointer max-md:w-full md:h-11 md:text-sm"
          >
            {busy === "save" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
            Approve plan
          </button>
        </footer>
      )}

      {view.status === "active" && (
        <UnsavedChangesBar
          isDirty={isDirty && busy !== "draft"}
          isSaving={busy === "save"}
          onReset={() => replacePlan(view.plan)}
          onSave={() => void save()}
        />
      )}
    </div>
  );
}
