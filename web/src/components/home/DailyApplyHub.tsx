"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  X,
  Send,
  RotateCcw,
  Loader2,
  Rocket,
  Zap,
  Sparkles,
  Target,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import type {
  ApplyProfileChips,
  HabitState,
  Job,
  ScreeningVault,
} from "@/types";
import type { AppliedTodaySummaryItem } from "@/lib/supabase/queries";
import {
  classifyAtsEffort,
  rankSprintJobs,
  SNOOZE_DEFAULT_DAYS,
} from "@/lib/daily-sprint";
import { GAMIFICATION_CONFIG } from "@/lib/gamification";
import { CompanyIntelModal } from "@/components/jobs/CompanyIntelModal";
import { OutreachDrawer } from "@/components/jobs/OutreachDrawer";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import {
  MomentumBar,
  type HomeMode,
  type SprintFilter,
} from "./MomentumBar";
import { ApplySprintCard } from "./ApplySprintCard";
import { ApplyKitPanel } from "./ApplyKitPanel";
import { QuickTriageDeck } from "./QuickTriageDeck";
import { DailyGoalCompleteCard } from "./DailyGoalCompleteCard";

const PdfViewer = dynamic(() => import("@/components/resume/PdfViewer"), {
  ssr: false,
  loading: () => null,
});

interface UndoRecord {
  job: Job;
  type: "pass" | "snooze";
  previousInterest: boolean | null;
  previousSnoozedUntil: string | null;
}

interface DailyApplyHubProps {
  initialSprintJobs: Job[];
  initialTriageJobs: Job[];
  initialDailyApplyGoal: number;
  initialAppliedTodayCount: number;
  initialAppliedTodayJobs: AppliedTodaySummaryItem[];
  initialHabitState: HabitState;
  initialScreeningVault: ScreeningVault;
  candidateProfile: ApplyProfileChips;
  hasApiKey: boolean;
  dueFollowUpsCount: number;
  upcomingInterviewsCount: number;
  initialNowIso: string;
}

export function DailyApplyHub({
  initialSprintJobs,
  initialTriageJobs,
  initialDailyApplyGoal,
  initialAppliedTodayCount,
  initialAppliedTodayJobs,
  initialHabitState,
  initialScreeningVault,
  candidateProfile,
  hasApiKey,
  dueFollowUpsCount,
  upcomingInterviewsCount,
  initialNowIso,
}: DailyApplyHubProps) {
  const [sprintJobs, setSprintJobs] = useState<Job[]>(initialSprintJobs);
  const [triageJobs, setTriageJobs] = useState<Job[]>(initialTriageJobs);
  const [dailyApplyGoal, setDailyApplyGoal] = useState<number>(initialDailyApplyGoal);
  const [appliedTodayCount, setAppliedTodayCount] = useState<number>(
    initialAppliedTodayCount,
  );
  const [appliedTodayJobs, setAppliedTodayJobs] = useState<AppliedTodaySummaryItem[]>(
    initialAppliedTodayJobs,
  );
  const [habitState, setHabitState] = useState<HabitState>(initialHabitState);
  const [screeningVault, setScreeningVault] = useState<ScreeningVault>(
    initialScreeningVault,
  );

  const [mode, setMode] = useState<HomeMode>(() =>
    initialTriageJobs.length > 0 &&
    initialAppliedTodayCount < initialDailyApplyGoal &&
    (initialHabitState.locked_count_today ?? 0) < initialDailyApplyGoal
      ? "triage"
      : "sprint",
  );
  const [recentLockedJobId, setRecentLockedJobId] = useState<string | null>(null);
  const [targetHitDialog, setTargetHitDialog] = useState<{
    lockedCount: number;
    reason: "target" | "completed";
    remainingTriage: number;
  } | null>(null);
  const { markJobMutated } = useRealtimeJobs();
  const [sprintFilter, setSprintFilter] = useState<SprintFilter>("all");
  const [selectedSprintJobId, setSelectedSprintJobId] = useState<string | null>(null);
  const [bonusMode, setBonusMode] = useState(false);

  const [isSavingGoal, setIsSavingGoal] = useState(false);
  const [tailoringJobId, setTailoringJobId] = useState<string | null>(null);
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null);
  const [isRescoringIntel, setIsRescoringIntel] = useState(false);

  // Toast & Post-Apply Outreach nudge
  const [statusBanner, setStatusBanner] = useState<{
    message: string;
    tone: "success" | "info" | "error";
    outreachJob?: Job;
  } | null>(null);
  const [undoRecord, setUndoRecord] = useState<UndoRecord | null>(null);

  // Modals
  const [intelJob, setIntelJob] = useState<Job | null>(null);
  const [outreachJob, setOutreachJob] = useState<Job | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    title: string;
    pdfData: Uint8Array | null;
    isLoading: boolean;
    error: string | null;
  } | null>(null);

  const referenceTimeMs = useMemo(
    () => new Date(initialNowIso).getTime(),
    [initialNowIso],
  );

  const filteredSprintJobs = useMemo(() => {
    if (sprintFilter === "fresh") {
      return sprintJobs.filter((j) => {
        if (!j.scraped_at) return false;
        const ageHrs =
          (referenceTimeMs - new Date(j.scraped_at).getTime()) / (1000 * 60 * 60);
        return ageHrs <= 48;
      });
    }
    if (sprintFilter === "fast") {
      return sprintJobs.filter(
        (j) => classifyAtsEffort(j.application_url, j.provider).tier === "fast",
      );
    }
    return sprintJobs;
  }, [sprintJobs, sprintFilter, referenceTimeMs]);

  const activeSprintIndex = useMemo(() => {
    if (!selectedSprintJobId) return 0;
    const found = filteredSprintJobs.findIndex(
      (j) => j.job_id === selectedSprintJobId,
    );
    return found >= 0 ? found : 0;
  }, [filteredSprintJobs, selectedSprintJobId]);

  const activeSprintJob = filteredSprintJobs[activeSprintIndex] ?? null;
  const upNextJobs = useMemo(
    () =>
      filteredSprintJobs.filter(
        (j) => j.job_id !== activeSprintJob?.job_id,
      ),
    [filteredSprintJobs, activeSprintJob],
  );
  const isGoalReached = appliedTodayCount >= dailyApplyGoal;

  const lockedCountToday = habitState.locked_count_today ?? 0;

  const handleSaveDailyGoal = async (nextGoal: number) => {
    setIsSavingGoal(true);
    try {
      const res = await fetch("/api/home/habit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_goal", dailyApplyGoal: nextGoal }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to update goal");
      setDailyApplyGoal(data.dailyApplyGoal);
      if (data.habitState) setHabitState(data.habitState);
      if (data.appliedTodayCount < data.dailyApplyGoal) {
        setBonusMode(false);
      }
      setStatusBanner({
        message: `Daily goal set to ${data.dailyApplyGoal} application${data.dailyApplyGoal === 1 ? "" : "s"}/day.`,
        tone: "info",
      });
    } catch (err) {
      setStatusBanner({
        message: err instanceof Error ? err.message : "Failed to save goal",
        tone: "error",
      });
    } finally {
      setIsSavingGoal(false);
    }
  };

  const handleSaveVault = async (nextVault: ScreeningVault) => {
    const res = await fetch("/api/home/habit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_vault", screeningVault: nextVault }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "Failed to save screening defaults");
    setScreeningVault(data.screeningVault);
    setStatusBanner({
      message: "Screening defaults saved.",
      tone: "info",
    });
  };

  const handleTailorNow = async (jobId: string) => {
    if (tailoringJobId) return;
    setTailoringJobId(jobId);
    markJobMutated(jobId);
    try {
      const res = await fetch(`/api/jobs/${jobId}/customize-resume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      markJobMutated(jobId);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to tailor resume");

      const patchJob = (j: Job): Job =>
        j.job_id === jobId
          ? {
              ...j,
              customized_resume_id: data.customized_resume_id ?? j.customized_resume_id,
              resume_score: data.resume_score ?? j.resume_score,
              total_score: data.total_score ?? j.total_score,
              score_breakdown: data.score_breakdown ?? j.score_breakdown,
              resume_score_stage: "custom",
            }
          : j;

      setSprintJobs((prev) => prev.map(patchJob));
      setTriageJobs((prev) => prev.map(patchJob));
      setStatusBanner({
        message: "Tailored PDF is ready to download!",
        tone: "success",
      });
    } catch (err) {
      setStatusBanner({
        message: err instanceof Error ? err.message : "Failed to tailor resume",
        tone: "error",
      });
    } finally {
      setTailoringJobId(null);
    }
  };

  const handlePreviewPdf = async (resumeId: string, title: string) => {
    setPreviewModal({ title, pdfData: null, isLoading: true, error: null });
    try {
      const res = await fetch(`/api/customized_resumes/${resumeId}/pdf`);
      if (!res.ok) throw new Error("Failed to load PDF preview");
      const buffer = await res.arrayBuffer();
      setPreviewModal({
        title,
        pdfData: new Uint8Array(buffer),
        isLoading: false,
        error: null,
      });
    } catch (err) {
      setPreviewModal({
        title,
        pdfData: null,
        isLoading: false,
        error: err instanceof Error ? err.message : "Preview error",
      });
    }
  };

  const recordTriageProgress = async (locked: boolean = false) => {
    try {
      const res = await fetch("/api/home/habit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "record_triage", count: 1, locked }),
      });
      const data = await res.json();
      if (res.ok && data.habitState) {
        setHabitState(data.habitState);
        if (data.rewards?.livesEarned > 0) {
          setStatusBanner({
            message: `❤️ +1 Life earned for reviewing ${GAMIFICATION_CONFIG.lives.reviewsRequiredForLife} jobs today! (${data.habitState.lives}/${GAMIFICATION_CONFIG.lives.maxLives} Lives)`,
            tone: "success",
          });
        }
      }
    } catch {
      // Non-fatal
    }
  };

  const handleDismissLockPrompt = async () => {
    setTargetHitDialog(null);
    setHabitState((prev) => ({
      ...prev,
      lock_prompt_dismissed_date: prev.locked_date ?? "dismissed",
    }));
    try {
      const res = await fetch("/api/home/habit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dismiss_lock_prompt" }),
      });
      const data = await res.json();
      if (res.ok && data.habitState) {
        setHabitState(data.habitState);
      }
    } catch {
      // Non-fatal
    }
  };

  const handleMoveToSprintFromDialog = () => {
    void handleDismissLockPrompt();
    setUndoRecord(null);
    setStatusBanner(null);
    if (recentLockedJobId) {
      setSelectedSprintJobId(recentLockedJobId);
    }
    setSprintFilter("all");
    setMode("sprint");
  };

  const handlePass = useCallback(
    async (job: Job, fromTriage: boolean = false) => {
      markJobMutated(job.job_id);
      setUndoRecord({
        job,
        type: "pass",
        previousInterest: job.is_interested ?? null,
        previousSnoozedUntil: job.snoozed_until ?? null,
      });
      const remainingTriageCount = fromTriage
        ? triageJobs.filter((j) => j.job_id !== job.job_id).length
        : triageJobs.length;
      setSprintJobs((prev) => prev.filter((j) => j.job_id !== job.job_id));
      setTriageJobs((prev) => prev.filter((j) => j.job_id !== job.job_id));

      if (fromTriage && remainingTriageCount === 0) {
        setTargetHitDialog({
          lockedCount: lockedCountToday,
          reason: "completed",
          remainingTriage: 0,
        });
      }

      try {
        const res = await fetch(`/api/jobs/${job.job_id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_interested: false }),
        });
        if (!res.ok) throw new Error("Failed to pass job");
        if (fromTriage) await recordTriageProgress(false);
      } catch (err) {
        setStatusBanner({
          message: err instanceof Error ? err.message : "Failed to update job",
          tone: "error",
        });
      }
    },
    [markJobMutated, triageJobs, lockedCountToday],
  );

  const handleSnooze = useCallback(
    async (job: Job, fromTriage: boolean = false) => {
      markJobMutated(job.job_id);
      const snoozeUntil = new Date(
        Date.now() + SNOOZE_DEFAULT_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString();

      setUndoRecord({
        job,
        type: "snooze",
        previousInterest: job.is_interested ?? null,
        previousSnoozedUntil: job.snoozed_until ?? null,
      });
      const remainingTriageCount = fromTriage
        ? triageJobs.filter((j) => j.job_id !== job.job_id).length
        : triageJobs.length;
      setSprintJobs((prev) => prev.filter((j) => j.job_id !== job.job_id));
      setTriageJobs((prev) => prev.filter((j) => j.job_id !== job.job_id));

      if (fromTriage && remainingTriageCount === 0) {
        setTargetHitDialog({
          lockedCount: lockedCountToday,
          reason: "completed",
          remainingTriage: 0,
        });
      }

      try {
        const res = await fetch(`/api/jobs/${job.job_id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            snoozed_until: snoozeUntil,
            last_surfaced_at: new Date().toISOString(),
          }),
        });
        if (!res.ok) throw new Error("Failed to snooze job");
        if (fromTriage) await recordTriageProgress(false);
      } catch (err) {
        setStatusBanner({
          message: err instanceof Error ? err.message : "Failed to snooze job",
          tone: "error",
        });
      }
    },
    [markJobMutated, triageJobs, lockedCountToday],
  );

  const handleLockIn = useCallback(async (job: Job) => {
    markJobMutated(job.job_id);
    // Clear any stale Pass/Snooze undo toast when locking in a role
    setUndoRecord(null);

    const remainingTriageCount = triageJobs.filter(
      (j) => j.job_id !== job.job_id,
    ).length;
    const nextLocked = (habitState.locked_count_today ?? 0) + 1;
    const promptAlreadyDismissedToday = Boolean(habitState.lock_prompt_dismissed_date);

    setRecentLockedJobId((prev) => prev || job.job_id);
    setHabitState((prev) => ({
      ...prev,
      triage_count_today: prev.triage_count_today + 1,
      locked_count_today: (prev.locked_count_today ?? 0) + 1,
    }));
    setTriageJobs((prev) => prev.filter((j) => j.job_id !== job.job_id));
    setSprintJobs((prev) => {
      const updatedJob: Job = { ...job, is_interested: true };
      const without = prev.filter((j) => j.job_id !== job.job_id);
      return rankSprintJobs([updatedJob, ...without]);
    });

    const hitTarget = nextLocked >= dailyApplyGoal;
    if (remainingTriageCount === 0) {
      setStatusBanner(null);
      setTargetHitDialog({
        lockedCount: nextLocked,
        reason: "completed",
        remainingTriage: 0,
      });
    } else if (hitTarget && !promptAlreadyDismissedToday) {
      setStatusBanner(null);
      setTargetHitDialog({
        lockedCount: nextLocked,
        reason: "target",
        remainingTriage: remainingTriageCount,
      });
    } else {
      setStatusBanner({
        message: `Locked "${job.job_title}" at ${job.company} (${nextLocked}/${dailyApplyGoal} today).`,
        tone: "info",
      });
    }

    try {
      await fetch(`/api/jobs/${job.job_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_interested: true }),
      });
      await recordTriageProgress(true);
    } catch {
      // Non-fatal
    }
  }, [markJobMutated, triageJobs, habitState, dailyApplyGoal]);

  const handleUndo = useCallback(async () => {
    if (!undoRecord) return;
    const record = undoRecord;
    markJobMutated(record.job.job_id);
    setUndoRecord(null);

    setSprintJobs((prev) => rankSprintJobs([record.job, ...prev]));
    if (record.previousInterest === null) {
      setTriageJobs((prev) => [record.job, ...prev]);
    }

    try {
      await fetch(`/api/jobs/${record.job.job_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_interested: record.previousInterest,
          snoozed_until: record.previousSnoozedUntil,
        }),
      });
    } catch {
      // Non-fatal
    }
  }, [undoRecord, markJobMutated]);

  const handleMarkApplied = async (job: Job) => {
    if (applyingJobId) return;
    setApplyingJobId(job.job_id);
    markJobMutated(job.job_id);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "applied",
          application_date: new Date().toISOString(),
        }),
      });
      if (!res.ok) throw new Error("Failed to mark job as applied");

      setSprintJobs((prev) => prev.filter((j) => j.job_id !== job.job_id));
      setTriageJobs((prev) => prev.filter((j) => j.job_id !== job.job_id));

      const habitRes = await fetch("/api/home/habit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "record_apply" }),
      });
      const habitData = await habitRes.json();
      if (habitRes.ok) {
        setAppliedTodayCount(habitData.appliedTodayCount);
        setAppliedTodayJobs(habitData.appliedTodayJobs || []);
        if (habitData.habitState) setHabitState(habitData.habitState);
      } else {
        setAppliedTodayCount((c) => c + 1);
      }

      setStatusBanner({
        message: `Applied! "${job.job_title}" at ${job.company} logged to Applied.`,
        tone: "success",
        outreachJob: job,
      });
    } catch (err) {
      setStatusBanner({
        message: err instanceof Error ? err.message : "Failed to mark applied",
        tone: "error",
      });
    } finally {
      setApplyingJobId(null);
    }
  };

  const handleRescoreIntel = async () => {
    if (!intelJob || isRescoringIntel) return;
    setIsRescoringIntel(true);
    markJobMutated(intelJob.job_id);
    try {
      const res = await fetch(`/api/jobs/${intelJob.job_id}/rescore`, {
        method: "POST",
      });
      markJobMutated(intelJob.job_id);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to rescore");

      const patch = (j: Job): Job =>
        j.job_id === intelJob.job_id
          ? {
              ...j,
              resume_score: data.resume_score ?? j.resume_score,
              dream_score: data.dream_score ?? j.dream_score,
              total_score: data.total_score ?? j.total_score,
              score_breakdown: data.score_breakdown ?? j.score_breakdown,
            }
          : j;

      setSprintJobs((prev) => prev.map(patch));
      setTriageJobs((prev) => prev.map(patch));
      setIntelJob((prev) => (prev ? patch(prev) : null));
    } finally {
      setIsRescoringIntel(false);
    }
  };

  // Keyboard shortcuts (ignored when typing in inputs/textareas)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.key === "z" || e.key === "Z") && undoRecord) {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (mode === "triage" && triageJobs[0]) {
        const card = triageJobs[0];
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          handlePass(card, true);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          handleSnooze(card, true);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          handleLockIn(card);
        }
      } else if (mode === "sprint" && activeSprintJob && (!isGoalReached || bonusMode)) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          handlePass(activeSprintJob, false);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          handleSnooze(activeSprintJob, false);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    mode,
    triageJobs,
    activeSprintJob,
    isGoalReached,
    bonusMode,
    undoRecord,
    handleUndo,
    handlePass,
    handleSnooze,
    handleLockIn,
  ]);

  return (
    <div className="lg:h-full lg:flex lg:flex-col lg:min-h-0 lg:overflow-hidden">
      <MomentumBar
        mode={mode}
        onModeChange={(nextMode) => {
          setUndoRecord(null);
          setStatusBanner(null);
          setMode(nextMode);
        }}
        sprintFilter={sprintFilter}
        onSprintFilterChange={(f) => {
          setSprintFilter(f);
          setSelectedSprintJobId(null);
        }}
        dailyApplyGoal={dailyApplyGoal}
        appliedTodayCount={appliedTodayCount}
        appliedTodayJobs={appliedTodayJobs}
        habitState={habitState}
        sprintCount={sprintJobs.length}
        triageCount={triageJobs.length}
        dueFollowUpsCount={dueFollowUpsCount}
        upcomingInterviewsCount={upcomingInterviewsCount}
        onSaveDailyGoal={handleSaveDailyGoal}
        isSavingGoal={isSavingGoal}
      />

      {/* Status / Undo / Post-Apply Outreach Toast */}
      {(statusBanner || undoRecord) && (
        <div
          className={`mb-3 shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2 text-xs font-medium shadow-2xs ${
            statusBanner?.tone === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : statusBanner?.tone === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-zinc-200 bg-white text-zinc-700"
          }`}
        >
          <span>
            {statusBanner?.message ||
              (undoRecord?.type === "pass"
                ? `Passed on "${undoRecord.job.job_title}" at ${undoRecord.job.company}.`
                : `Snoozed "${undoRecord?.job.job_title}" for 5 days.`)}
          </span>

          <div className="flex items-center gap-2">
            {statusBanner?.outreachJob && (
              <button
                type="button"
                onClick={() => setOutreachJob(statusBanner.outreachJob || null)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
              >
                <Send className="h-3 w-3" />
                <span>Bonus: Send Outreach Note</span>
              </button>
            )}
            {undoRecord && (
              <button
                type="button"
                onClick={handleUndo}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Undo</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setStatusBanner(null);
                setUndoRecord(null);
              }}
              className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Stage */}
      <div className="lg:flex-1 lg:min-h-0 lg:overflow-hidden">
      {mode === "triage" ? (
        <QuickTriageDeck
          jobs={triageJobs}
          sprintQueuePreview={sprintJobs}
          referenceTimeMs={referenceTimeMs}
          lockedCountToday={lockedCountToday}
          dailyApplyGoal={dailyApplyGoal}
          onPass={(j) => handlePass(j, true)}
          onSnooze={(j) => handleSnooze(j, true)}
          onLockIn={handleLockIn}
          onSwitchToSprint={() => {
            setUndoRecord(null);
            setStatusBanner(null);
            setMode("sprint");
          }}
        />
      ) : isGoalReached && !bonusMode ? (
        <DailyGoalCompleteCard
          dailyApplyGoal={dailyApplyGoal}
          appliedTodayCount={appliedTodayCount}
          appliedTodayJobs={appliedTodayJobs}
          habitState={habitState}
          triageCount={triageJobs.length}
          onStartBonusRound={() => setBonusMode(true)}
          onSwitchToTriage={() => {
            setUndoRecord(null);
            setStatusBanner(null);
            setMode("triage");
          }}
        />
      ) : activeSprintJob ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:h-full lg:min-h-0">
          <div className="lg:col-span-7 lg:h-full lg:min-h-0 lg:flex lg:flex-col">
            <ApplySprintCard
              job={activeSprintJob}
              upNextJobs={upNextJobs}
              cardIndex={activeSprintIndex}
              totalInDeck={filteredSprintJobs.length}
              candidateName={candidateProfile.name}
              referenceTimeMs={referenceTimeMs}
              hasApiKey={hasApiKey}
              onSelectSprintJob={(jobId) => setSelectedSprintJobId(jobId)}
              onTailorNow={handleTailorNow}
              isTailoring={tailoringJobId === activeSprintJob.job_id}
              onPreviewPdf={handlePreviewPdf}
              onMarkApplied={handleMarkApplied}
              isMarkingApplied={applyingJobId === activeSprintJob.job_id}
              onSnooze={(j) => handleSnooze(j, false)}
              onPass={(j) => handlePass(j, false)}
              onOpenIntel={() => setIntelJob(activeSprintJob)}
            />
          </div>
          <div className="lg:col-span-5 lg:h-full lg:min-h-0">
            <ApplyKitPanel
              job={activeSprintJob}
              candidateProfile={candidateProfile}
              screeningVault={screeningVault}
              onSaveVault={handleSaveVault}
              hasApiKey={hasApiKey}
            />
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-xl rounded-2xl border border-zinc-200 bg-white p-10 text-center shadow-xs">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-200">
            <Rocket className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-zinc-900">
            {sprintFilter !== "all"
              ? "No matches for this deck filter"
              : "Your Apply Sprint queue is clear"}
          </h2>
          <p className="mt-2 text-sm text-zinc-500">
            {sprintFilter !== "all"
              ? "Switch back to Smart Mix to see all qualifying matches."
              : "Run the scraper or check New Jobs to add fresh opportunities."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {sprintFilter !== "all" ? (
              <button
                type="button"
                onClick={() => setSprintFilter("all")}
                className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                Show Smart Mix ({sprintJobs.length})
              </button>
            ) : (
              <>
                {triageJobs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMode("triage")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-700 cursor-pointer"
                  >
                    <Zap className="h-4 w-4" />
                    Quick Triage ({triageJobs.length})
                  </button>
                )}
                <Link
                  href="/settings?tab=cloud"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <Sparkles className="h-4 w-4" />
                  Run Scraper
                </Link>
              </>
            )}
          </div>
        </div>
      )}
      </div>

      {/* Quick Inline PDF Preview Modal */}
      {previewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setPreviewModal(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-zinc-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-5 py-3.5">
              <h3 className="text-sm font-bold text-zinc-900 truncate">
                PDF Preview — {previewModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              {previewModal.isLoading ? (
                <div className="flex h-64 items-center justify-center gap-2 text-sm text-zinc-600">
                  <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
                  <span>Rendering ATS PDF...</span>
                </div>
              ) : previewModal.error ? (
                <p className="text-center text-sm text-rose-600">
                  {previewModal.error}
                </p>
              ) : (
                <PdfViewer pdfData={previewModal.pdfData} scale={0.95} />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Company Intel & Score Breakdown Modal */}
      <CompanyIntelModal
        job={intelJob}
        isOpen={Boolean(intelJob)}
        onClose={() => setIntelJob(null)}
        onRescore={handleRescoreIntel}
        isRescoring={isRescoringIntel}
      />

      {/* Post-Apply Outreach Copilot Drawer */}
      {outreachJob && (
        <OutreachDrawer
          job={outreachJob}
          isOpen={Boolean(outreachJob)}
          onClose={() => setOutreachJob(null)}
        />
      )}

      {/* Triage Target Hit Confirmation Dialog */}
      {targetHitDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={handleDismissLockPrompt}
        >
          <div
            style={{ animation: "var(--animate-pop-in)" }}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-slate-950 via-indigo-950 to-purple-950 px-6 py-5 text-white">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/20 text-emerald-300">
                  {targetHitDialog.reason === "completed" ? (
                    <CheckCircle2 className="h-6 w-6" />
                  ) : (
                    <Target className="h-6 w-6" />
                  )}
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    {targetHitDialog.reason === "completed"
                      ? "Quick Triage Complete"
                      : "Daily Target Hit"}
                  </p>
                  <h3 className="text-lg font-bold">
                    {targetHitDialog.reason === "completed"
                      ? "All unreviewed matches triaged"
                      : `${targetHitDialog.lockedCount} of ${dailyApplyGoal} roles locked in today`}
                  </h3>
                </div>
              </div>
            </div>

            <div className="p-6">
              <p className="text-sm leading-relaxed text-zinc-600">
                {targetHitDialog.reason === "completed"
                  ? "You’ve cleared your triage queue. Ready to move into your Apply Sprint and submit applications?"
                  : "You’ve hit today’s lock-in target. Shall we move straight into your Apply Sprint to submit them now, or keep triaging?"}
              </p>

              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row-reverse">
                <button
                  type="button"
                  onClick={handleMoveToSprintFromDialog}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-indigo-700 cursor-pointer"
                >
                  <span>Move to Apply Sprint</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                {targetHitDialog.remainingTriage > 0 ? (
                  <button
                    type="button"
                    onClick={handleDismissLockPrompt}
                    className="inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 cursor-pointer"
                  >
                    Keep Triaging
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleDismissLockPrompt}
                    className="inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 cursor-pointer"
                  >
                    Stay Here
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
