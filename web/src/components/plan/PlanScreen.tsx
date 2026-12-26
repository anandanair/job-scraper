"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, CheckCircle2, Loader2, MessagesSquare, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import FindJobsButton from "@/components/phone/FindJobsButton";
import { SettingsCard, SettingsSectionHeader } from "@/components/settings/SettingsPrimitives";
import { UnsavedChangesBar } from "@/components/shared/UnsavedChangesBar";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { basicsFromPlan } from "@/lib/plan/interview/types";
import type { PlanView } from "@/lib/plan/service";
import type { SearchPlan } from "@/lib/plan/types";
import { planProblems } from "@/lib/plan/validate";
import { plainButton, primaryButton, quietButton } from "./buttons";
import { errorText, loadPlanView, planRequest, samePlan } from "./client";
import { PlanInterview } from "./interview/PlanInterview";
import { PlanChange } from "./PlanChange";
import { PlanEditor } from "./PlanEditor";
import { PlanHistory } from "./PlanHistory";
import { SearchOptions, type SearchOptionValues } from "./SearchOptions";
import { usePlanDraftSaving } from "./usePlanDraftSaving";
import { usePlanSync } from "./usePlanSync";

const DESCRIPTIONS: Record<PlanView["status"], string> = {
  review: "Look this over and change anything that's wrong. Shortlisted looks for jobs once you approve it.",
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
  const [busy, setBusy] = useState<"save" | "reload" | null>(null);
  const [justApproved, setJustApproved] = useState(false);
  const [interviewing, setInterviewing] = useState(false);
  /** The AI is working on a change to the plan. */
  const [changeRunning, setChangeRunning] = useState(false);
  /** The user chose to go on with the plan made from their old settings. */
  const [keepsSettings, setKeepsSettings] = useState(false);
  const sync = usePlanSync();

  const reviewing = view.status === "review";
  const openInterview = view.interview?.kind === "full" ? view.interview : null;
  const choosing = reviewing && !keepsSettings && (view.origin === "upgrade" || openInterview !== null);
  const isDirty = !samePlan(plan, view.plan);
  const [problem] = planProblems(plan);
  const settleDraft = usePlanDraftSaving(plan, view.plan, reviewing && busy === null && !interviewing);

  useEffect(() => {
    if (belongsInSettings) router.replace("/settings?tab=plan");
  }, [belongsInSettings, router]);

  const showView = (next: PlanView) => {
    setView(next);
    setPlan(next.plan);
    setRevision((n) => n + 1);
  };

  const reload = async () => {
    const next = await loadPlanView();
    showView(next);
    return next;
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

  const startInterview = async () => {
    if (!reviewing && isDirty) {
      toast("Save or discard your edits first.");
      return;
    }
    // The AI may have gone on after the user left, and starting anew would drop saved answers.
    setBusy("reload");
    try {
      await settleDraft();
      const next = await loadPlanView();
      const open = next.interview?.kind === "full";
      if (open || openInterview) showView(next);
      setInterviewing(open || !openInterview);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const leaveInterview = async () => {
    setInterviewing(false);
    await reload().catch((err) => toast.error(errorText(err)));
  };

  const dropInterview = async () => {
    const ok = await confirm({
      title: "Stop planning?",
      description: "The answers you gave this time are thrown away. The plan you use now stays as it is.",
      confirmLabel: "Stop planning",
      cancelLabel: "Keep my answers",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await planRequest("/interview", "POST", { action: "drop", revision: openInterview?.revision });
    } catch (err) {
      toast.error(errorText(err));
    }
    await reload().catch(() => {});
  };

  const save = async () => {
    if (problem) {
      toast.error(problem);
      return;
    }
    setBusy("save");
    try {
      await settleDraft();
      const checked = await sync.check(view.plan, plan);
      if (!checked) return;
      const saved = await planRequest<{ plan: SearchPlan; version: number }>("", "POST", { plan: checked, version: view.version });
      // Even if loading the history fails, the plan itself is saved.
      showView(await loadPlanView().catch(() => ({ ...view, status: "active" as const, ...saved })));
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

  if (belongsInSettings) return null;

  const frame = (title: string, description: string, body: ReactNode, footer: ReactNode, padded = false) => (
    <div ref={top} className={embedded ? "space-y-4" : "mx-auto flex h-full min-h-0 w-full max-w-4xl flex-col px-1 sm:px-3"}>
      {embedded ? (
        <SettingsSectionHeader title={title} description={description} />
      ) : (
        <header className="shrink-0 border-b border-border/70 pb-3.5 sm:pt-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </header>
      )}
      <div className={`${embedded ? "" : "min-h-0 flex-1 overflow-y-auto overscroll-contain py-4"} ${padded ? "pb-24" : embedded ? "pb-4" : ""}`}>{body}</div>
      {footer && (
        <footer
          className={`shrink-0 border-t border-border/70 py-3 ${
            // On phones the whole page scrolls, inside some padding the bar has to cover.
            embedded ? "sticky bottom-0 z-10 bg-background max-md:-bottom-2.5 sm:max-md:-bottom-3" : ""
          }`}
        >
          {/* As wide as the questions above it, so the buttons belong to them. */}
          <div className={`flex flex-wrap items-center gap-2 ${interviewing ? "mx-auto max-w-2xl" : ""}`}>{footer}</div>
        </footer>
      )}
      {sync.dialog}
    </div>
  );

  if (interviewing) {
    return (
      <PlanInterview
        initial={openInterview}
        initialBasics={basicsFromPlan(plan, view.resumeLanguages)}
        onFinished={async () => {
          await reload();
          setInterviewing(false);
          top.current?.scrollIntoView({ block: "nearest" });
        }}
        onLeave={() => void leaveInterview()}
        onStale={async () => {
          const next = await reload();
          if (next.interview?.kind === "full") return next.interview;
          setInterviewing(false);
          return null;
        }}
        frame={({ title, description, body, actions }) => frame(title, description, <div className="mx-auto max-w-2xl">{body}</div>, actions)}
      />
    );
  }

  const title = embedded ? "Search plan" : "How I'll search for you";

  if (view.status !== "review" && view.status !== "active") {
    return frame(
      title,
      DESCRIPTIONS[view.status],
      <SettingsCard className="mx-auto max-w-lg space-y-4 text-center">
        <p className="text-sm text-foreground-secondary">
          {view.status === "update_pending"
            ? "Shortlisted needs to update your database first. Follow the message at the top of the app on your computer, then come back here."
            : "Your database didn't answer. Your plan is safe. Check your connection and try again."}
        </p>
        <button type="button" onClick={() => void retry()} disabled={busy !== null} className={plainButton}>
          <RefreshCw className={`size-4 ${busy === "reload" ? "animate-spin" : ""}`} aria-hidden /> Try again
        </button>
      </SettingsCard>,
      null
    );
  }

  if (choosing) {
    return frame(
      embedded ? "Search plan" : "Let's plan your search",
      "Every search and every score follows one plan. Shortlisted looks for jobs once you approve yours.",
      <SettingsCard className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <MessagesSquare className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight text-foreground">
              {openInterview ? "You're partway through planning" : "Tell the AI what you want next"}
            </h2>
            <p className="mt-1 text-sm text-foreground-secondary">
              {openInterview
                ? "Your answers are saved. Go on where you stopped."
                : "It reads your resume and asks a few questions, one at a time. Most people need 6 to 10. The better it knows you, the better your matches."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryButton} disabled={busy !== null} onClick={() => void startInterview()}>
            <Sparkles className="size-4" aria-hidden /> {openInterview ? "Continue" : "Start planning"}
          </button>
          <button type="button" className={quietButton} onClick={() => setKeepsSettings(true)}>
            {view.origin === "upgrade" ? "Keep my current search settings" : "Look at the plan so far"}
          </button>
        </div>
      </SettingsCard>,
      null
    );
  }

  const changing = view.status === "active" && (changeRunning || view.proposal !== null || view.interview?.kind === "change");

  return frame(
    title,
    DESCRIPTIONS[view.status],
    <div className="space-y-5">
      {justApproved && (
        <SettingsCard className="flex flex-wrap items-center justify-between gap-4 border-success-border bg-success-soft/50">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-foreground">Your plan is approved</p>
              <p className="text-sm text-muted-foreground">Shortlisted follows it from now on. You can also look for jobs right away.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FindJobsButton />
            <Link href="/" className={quietButton}>
              Go to Home <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </SettingsCard>
      )}

      {openInterview && !reviewing && (
        <SettingsCard className="flex flex-wrap items-center justify-between gap-3 border-info-border bg-info-soft/40">
          <p className="text-sm text-foreground">You started planning again. Your answers are saved, and this plan stays in use.</p>
          <div className="flex gap-2">
            <button type="button" className={primaryButton} disabled={busy !== null} onClick={() => void startInterview()}>
              Continue
            </button>
            <button type="button" className={quietButton} onClick={() => void dropInterview()}>
              Stop planning
            </button>
          </div>
        </SettingsCard>
      )}

      {view.status === "active" && !openInterview && (
        <PlanChange
          plan={view.plan}
          proposal={view.proposal}
          interview={view.interview}
          resumeChanged={view.resumeChanged}
          hasUnsavedEdits={isDirty}
          onRunning={setChangeRunning}
          onChanged={async () => void (await reload())}
          onPlanAgain={() => void startInterview()}
        />
      )}

      {/* While a suggestion is made or waits, the plan can't be edited: it would undo the edits. */}
      {!changing && (
        <>
          <div inert={busy === "save"}>
            <PlanEditor key={revision} plan={plan} onChange={setPlan} />
          </div>
          <SearchOptions initial={searchOptions} onSaved={onSearchOptionsSaved} />
          <PlanHistory history={view.history} hasUnsavedEdits={isDirty} onChanged={async () => void (await reload())} />
        </>
      )}

      {view.status === "active" && !changing && (
        <UnsavedChangesBar isDirty={isDirty} isSaving={busy === "save"} onReset={() => showView(view)} onSave={() => void save()} />
      )}
    </div>,
    reviewing && (
      <>
        <button type="button" className={quietButton} disabled={busy !== null} onClick={() => void startInterview()}>
          <MessagesSquare className="size-4" aria-hidden /> {openInterview ? "Continue planning" : "Plan again from the start"}
        </button>
        {problem && <p className="text-sm text-muted-foreground">{problem}</p>}
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy !== null}
          className="ml-auto inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 cursor-pointer max-md:w-full md:h-11 md:text-sm"
        >
          {busy === "save" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
          Approve plan
        </button>
      </>
    ),
    view.status === "active" && isDirty
  );
}
