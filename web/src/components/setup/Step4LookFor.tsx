"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Clock, GitFork, Loader2, Lock, MessagesSquare, Rocket } from "lucide-react";
import { AppSettings } from "@/types";
import { resolveGeoLocation } from "@/lib/setup/geoLocations";
import { getAllowedExecutionTimes, getDefaultScheduleTime, isValidTimezone } from "@/lib/schedule-utils";
import { basicsFromPlan, type Interview } from "@/lib/plan/interview/types";
import { preparePlan } from "@/lib/plan/prepare";
import type { PlanView } from "@/lib/plan/service";
import { emptyPlan, type SearchPlan } from "@/lib/plan/types";
import { planProblems } from "@/lib/plan/validate";
import { errorText, loadPlanView, planRequest } from "@/components/plan/client";
import { PlanInterview } from "@/components/plan/interview/PlanInterview";
import { PlanEditor } from "@/components/plan/PlanEditor";
import { usePlanDraftSaving } from "@/components/plan/usePlanDraftSaving";
import { usePlanSync } from "@/components/plan/usePlanSync";
import { AppSelect } from "@/components/ui/app-select";
import { GitHubAutomationDialog } from "./GitHubAutomationDialog";
import { SetupStepLayout, setupCard, setupGhostButton, setupPrimaryButton, setupSecondaryButton, stepEyebrow } from "./SetupLayout";

export type FinishedAutomationMode = "local" | "github" | "manual";

interface GitHubDialogProps {
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
  llmApiKey?: string;
  llmModel?: string;
  llmTier?: "free" | "paid";
  llmProvider?: string;
  initialJobsPerDay?: number;
  initialResumesPerDay?: number;
}

interface Step4LookForProps {
  initialSettings?: AppSettings | null;
  githubProps: GitHubDialogProps;
  /** Data is kept on this computer: GitHub cloud runs can't reach it. */
  localDatabase?: boolean;
  onBack: () => void;
  /**
   * Everything is saved and setup is marked complete; start the first run.
   * startedAt is taken before saving so a run kicked off by enabling the schedule still counts.
   */
  onFinished: (startedAt: string, mode: FinishedAutomationMode) => void;
}

function detectTimezone(saved?: string | null): string {
  if (saved && isValidTimezone(saved)) return saved;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidTimezone(tz)) return tz;
  } catch {}
  return "Asia/Singapore";
}

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) throw new Error(data?.error || "Something went wrong while saving.");
  return data;
}

/** A plan with nothing in it yet but the place from the resume, so there is something to look at. */
async function blankPlan(): Promise<SearchPlan> {
  const resume = await fetch("/api/base-resume")
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const city = typeof resume?.location === "string" ? resume.location.trim() : "";
  const place = city ? resolveGeoLocation(city, null) : null;
  return preparePlan({ ...emptyPlan(), locations: place ? [{ name: place.name, geoId: place.geoId, workModes: [] }] : [] });
}

/** The saved plan, after updating the database when it's from an older version. */
async function openPlan(): Promise<PlanView> {
  const view = await loadPlanView();
  if (view.status !== "update_pending") return view;
  await fetch("/api/system/schema-status", { method: "POST" }).catch(() => null);
  return loadPlanView();
}

export function Step4LookFor({
  initialSettings,
  githubProps,
  localDatabase = false,
  onBack,
  onFinished,
}: Step4LookForProps) {
  // --- The plan ---
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadTry, setLoadTry] = useState(0);
  const [plan, setPlan] = useState<SearchPlan | null>(null);
  const [savedPlan, setSavedPlan] = useState<SearchPlan>(emptyPlan);
  /** Set once a plan is approved, for example when coming back from a search that found nothing. */
  const [version, setVersion] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);
  const [resumeLanguages, setResumeLanguages] = useState<string[]>([]);
  const [interview, setInterview] = useState<Interview | null>(null);
  /** Answering the questions, or looking at the plan. */
  const [interviewing, setInterviewing] = useState(false);
  /** Planning again made a new plan next to an approved one. Finishing saves what is on screen. */
  const [hasProposal, setHasProposal] = useState(false);
  const planSync = usePlanSync();
  const [isSaving, setIsSaving] = useState(false);
  const hadSetup = Boolean(initialSettings?.setup_completed);

  const showPlan = useCallback((view: PlanView, blank?: SearchPlan) => {
    const next = blank ?? view.proposal ?? view.plan;
    setPlan(next);
    setSavedPlan(next);
    setHasProposal(view.proposal !== null);
    setVersion(view.version);
    setResumeLanguages(view.resumeLanguages);
    setInterview(view.interview?.kind === "full" ? view.interview : null);
    setRevision((n) => n + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const view = await openPlan();
        if (view.status === "update_pending") {
          throw new Error("Your database needs an update first. Go back to step 1 and set it up again; your data stays.");
        }
        if (view.status === "error") throw new Error("Couldn't read your database. Check your connection and try again.");
        // A new database comes with sample job titles in its settings. They are not the user's.
        const usable = (view.saved && view.plan.locations.length > 0) || hadSetup;
        const blank = usable ? undefined : await blankPlan();
        if (!alive) return;
        showPlan(view, blank);
        // Without a plan to look at, the interview is what this step is about.
        setInterviewing(view.interview?.kind === "full" || (blank ?? view.plan).directions.length === 0);
      } catch (err) {
        if (alive) setLoadError(errorText(err));
      }
    })();
    return () => {
      alive = false;
    };
  }, [hadSetup, loadTry, showPlan]);

  const hasDirections = Boolean(plan?.directions.length);
  const settleDraft = usePlanDraftSaving(plan ?? savedPlan, savedPlan, version === null && !interviewing && !isSaving);

  // --- Schedule ---
  const [timezone, setTimezone] = useState(() => detectTimezone(initialSettings?.schedule_timezone));
  const defaultTime = useMemo(() => getDefaultScheduleTime(timezone), [timezone]);
  const [scheduleHour, setScheduleHour] = useState<number>(
    typeof initialSettings?.schedule_hour === "number" ? initialSettings.schedule_hour : defaultTime.hour
  );
  const [scheduleMinute, setScheduleMinute] = useState<number>(
    typeof initialSettings?.schedule_minute === "number" ? initialSettings.schedule_minute : defaultTime.minute
  );
  const allowedTimes = useMemo(() => getAllowedExecutionTimes(timezone), [timezone]);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [localSupported, setLocalSupported] = useState(true);
  const [githubConnected, setGithubConnected] = useState(initialSettings?.automation_mode === "github");
  const [githubOpen, setGithubOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/system/local-schedule")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (alive && data) setLocalSupported(Boolean(data.supported));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const timeLabel =
    allowedTimes.find((t) => t.hour24 === scheduleHour && t.minute === scheduleMinute)?.label ||
    `${String(scheduleHour).padStart(2, "0")}:${String(scheduleMinute).padStart(2, "0")}`;

  const handleFinish = async () => {
    if (!plan) return;
    const [problem] = planProblems(plan);
    if (problem) {
      toast.error(problem);
      return;
    }

    const startedAt = new Date().toISOString();
    setIsSaving(true);
    try {
      await settleDraft();
      const checked = await planSync.check(savedPlan, plan);
      if (!checked) {
        setIsSaving(false);
        return;
      }
      if (hasProposal) {
        await planRequest("/changes", "POST", { action: "discard" });
        setHasProposal(false);
      }
      const saved = await planRequest<{ plan: SearchPlan; version: number }>("", "POST", { plan: checked, version, setup: true });
      // If a later step fails, trying again saves over this version instead of clashing with it.
      setVersion(saved.version);
      setPlan(saved.plan);
      setSavedPlan(saved.plan);

      const automationMode: FinishedAutomationMode = githubConnected ? "github" : localSupported ? "local" : "manual";
      await postJson("/api/settings", {
        schedule_timezone: timezone,
        schedule_hour: scheduleHour,
        schedule_minute: scheduleMinute,
        automation_mode: automationMode,
      });

      if (automationMode === "local") {
        try {
          await postJson("/api/system/local-schedule", { action: "enable" });
        } catch {
          toast.warning("Daily runs aren't on yet", {
            description: "You can turn them on in Settings → Schedule.",
          });
        }
      }

      await postJson("/api/setup/finish", {});
      onFinished(startedAt, automationMode);
    } catch (err: any) {
      toast.error(err?.message || "Could not save. Please try again.");
      setIsSaving(false);
    }
  };

  if (plan && interviewing) {
    return (
      <PlanInterview
        initial={interview}
        initialBasics={basicsFromPlan(plan, resumeLanguages)}
        setup
        onFinished={async () => {
          showPlan(await loadPlanView());
          setInterviewing(false);
        }}
        onLeave={onBack}
        onStale={async () => {
          const view = await loadPlanView();
          showPlan(view, view.saved ? undefined : plan);
          if (view.interview?.kind === "full") return view.interview;
          if (view.plan.directions.length > 0 && view.saved) setInterviewing(false);
          return null;
        }}
        frame={({ title, description, body, actions }) => (
          <SetupStepLayout
            eyebrow={stepEyebrow(4)}
            title={title}
            description={description}
            footer={actions && <div className="flex w-full flex-wrap items-center gap-2">{actions}</div>}
          >
            {body}
          </SetupStepLayout>
        )}
      />
    );
  }

  return (
    <SetupStepLayout
      eyebrow={stepEyebrow(4)}
      title="Here's how I'll search for you"
      description="Look it over and change anything that's wrong. You can edit it later too."
      footer={
        <>
          <button type="button" onClick={onBack} disabled={isSaving} className={setupGhostButton}>
            <ArrowLeft className="size-4" /> Back
          </button>
          {plan && (
            <button type="button" onClick={() => setInterviewing(true)} disabled={isSaving} className={setupGhostButton}>
              <MessagesSquare className="size-4" /> {interview ? "Continue planning" : "Plan again"}
            </button>
          )}
          <button
            type="button"
            onClick={handleFinish}
            disabled={isSaving || !hasDirections || !isValidTimezone(timezone)}
            className={`${setupPrimaryButton} ml-auto`}
          >
            {isSaving ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Saving…
              </>
            ) : (
              <>
                <Rocket className="size-4" /> Find my first jobs
              </>
            )}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {loadError ? (
          <div className={`${setupCard} space-y-4 text-center`}>
            <p className="text-sm text-foreground-secondary">{loadError}</p>
            <button
              type="button"
              className={setupSecondaryButton}
              onClick={() => {
                setLoadError(null);
                setLoadTry((n) => n + 1);
              }}
            >
              Try again
            </button>
          </div>
        ) : !plan ? (
          <div className="h-48 animate-pulse rounded-2xl bg-muted" role="status" aria-label="Loading" />
        ) : (
          <div inert={isSaving}>
            <PlanEditor key={revision} plan={plan} onChange={setPlan} />
          </div>
        )}

        {/* Schedule */}
        {hasDirections && (
          <section className="rounded-2xl border border-hero-primary-border bg-linear-to-r from-hero-primary-start via-hero-primary-mid to-hero-primary-end px-5 py-4">
            {githubConnected ? (
              <p className="flex items-center gap-2.5 text-sm text-foreground-secondary">
                <span className="flex size-8 items-center justify-center rounded-xl bg-card text-primary shadow-xs">
                  <GitFork className="size-4" />
                </span>
                Runs every day in the cloud with GitHub.
              </p>
            ) : localSupported ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="flex items-center gap-2.5 text-sm text-foreground-secondary">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-xs">
                      <Clock className="size-4" />
                    </span>
                    <span>
                      Runs daily at <strong className="font-semibold text-foreground">{timeLabel}</strong> on this computer
                      <button
                        type="button"
                        onClick={() => setScheduleOpen((v) => !v)}
                        className="ml-1.5 font-semibold text-primary hover:text-primary-soft-foreground"
                      >
                        {scheduleOpen ? "Done" : "Change"}
                      </button>
                    </span>
                  </p>
                  {localDatabase ? (
                    <span
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground/80"
                      title="Running in the cloud with GitHub needs your data in the cloud."
                    >
                      <Lock className="size-3" /> Run in the cloud with GitHub · Needs your data in the cloud
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setGithubOpen(true)}
                      className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    >
                      Run in the cloud with GitHub instead
                    </button>
                  )}
                </div>
                {scheduleOpen && (
                  <div className="grid gap-3 animate-card-enter sm:grid-cols-2">
                    <label className="space-y-1 text-xs font-semibold text-foreground-secondary">
                      <span>Time</span>
                      <AppSelect
                        value={`${scheduleHour}:${scheduleMinute}`}
                        onValueChange={(v) => {
                          const [h, m] = v.split(":").map(Number);
                          setScheduleHour(h);
                          setScheduleMinute(m);
                        }}
                        aria-label="Time"
                        options={allowedTimes.map((slot) => ({
                          value: `${slot.hour24}:${slot.minute}`,
                          label: `${slot.label}${slot.isRecommended ? " (recommended)" : ""}`,
                        }))}
                      />
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-foreground-secondary">
                      <span>Time zone</span>
                      <input
                        value={timezone}
                        onChange={(e) => {
                          const tz = e.target.value;
                          setTimezone(tz);
                          if (isValidTimezone(tz)) {
                            const def = getDefaultScheduleTime(tz);
                            setScheduleHour(def.hour);
                            setScheduleMinute(def.minute);
                          }
                        }}
                        aria-invalid={!isValidTimezone(timezone)}
                        className="h-10 w-full rounded-xl border border-input bg-card px-3 text-sm font-normal text-foreground"
                      />
                    </label>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-foreground-secondary">Automatic daily runs aren&apos;t available here.</p>
                <button
                  type="button"
                  onClick={() => setGithubOpen(true)}
                  className="text-xs font-semibold text-primary hover:text-primary-soft-foreground"
                >
                  Run in the cloud with GitHub
                </button>
              </div>
            )}
          </section>
        )}
      </div>

      {planSync.dialog}
      <GitHubAutomationDialog
        open={githubOpen}
        onOpenChange={setGithubOpen}
        onConnected={() => setGithubConnected(true)}
        {...githubProps}
      />
    </SetupStepLayout>
  );
}
