"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { emitHabitChanged } from "@/lib/habit-events";
import {
  FileText,
  Loader2,
  Rocket,
  Zap,
  Sparkles,
  Target,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
} from "lucide-react";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
} from "@/components/ui/app-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
import { toast } from "sonner";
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
import { homeCard } from "@/components/shared/surfaces";
import { usePassReason } from "@/components/jobs/pass/PassReasonDialog";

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

const UNDO_TOAST_ID = "daily-apply-undo";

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

  // Fresh server data (the "new matches" Refresh, router.refresh): start over from it.
  // Server props keep the same identity between renders, so this runs only on new data.
  useEffect(() => {
    setSprintJobs(initialSprintJobs);
    setTriageJobs(initialTriageJobs);
    setDailyApplyGoal(initialDailyApplyGoal);
    setAppliedTodayCount(initialAppliedTodayCount);
    setAppliedTodayJobs(initialAppliedTodayJobs);
    setHabitState(initialHabitState);
  }, [
    initialSprintJobs,
    initialTriageJobs,
    initialDailyApplyGoal,
    initialAppliedTodayCount,
    initialAppliedTodayJobs,
    initialHabitState,
  ]);

  // Keep the navbar's goal/streak widget in step with this page.
  const { current_streak, longest_streak, lives } = habitState;
  useEffect(() => {
    emitHabitChanged({
      dailyApplyGoal,
      appliedTodayCount,
      habitState: { current_streak, longest_streak, lives },
    });
  }, [dailyApplyGoal, appliedTodayCount, current_streak, longest_streak, lives]);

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
  const [isKitOpen, setIsKitOpen] = useState(false);
  const [tailoringJobId, setTailoringJobId] = useState<string | null>(null);
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null);
  const [isRescoringIntel, setIsRescoringIntel] = useState(false);

  // Pass/Snooze undo (shown as a Sonner toast with an Undo action; "Z" also undoes)
  const [undoRecord, setUndoRecord] = useState<UndoRecord | null>(null);
  const { tellUsWhy, dialog: passReasonDialog } = usePassReason();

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
      toast.info(`Daily goal set to ${data.dailyApplyGoal} application${data.dailyApplyGoal === 1 ? "" : "s"}/day.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save goal");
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
    toast.info("Screening defaults saved.");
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
      toast.success("Tailored PDF is ready to download!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to tailor resume");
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
          toast.success(`❤️ +1 Life earned for reviewing ${GAMIFICATION_CONFIG.lives.reviewsRequiredForLife} jobs today! (${data.habitState.lives}/${GAMIFICATION_CONFIG.lives.maxLives} Lives)`);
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

  const clearUndo = useCallback(() => {
    setUndoRecord(null);
    toast.dismiss(UNDO_TOAST_ID);
  }, []);

  const undoJob = useCallback(
    async (record: UndoRecord) => {
      markJobMutated(record.job.job_id);
      clearUndo();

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
    },
    [markJobMutated, clearUndo],
  );

  /** Remember a Pass/Snooze so it can be undone via the toast's Undo action or the "Z" key. */
  const recordUndo = useCallback(
    (record: UndoRecord) => {
      setUndoRecord(record);
      const releaseRecord = () =>
        setUndoRecord((current) => (current === record ? null : current));
      toast(
        record.type === "pass"
          ? `Passed on "${record.job.job_title}" at ${record.job.company}.`
          : `Snoozed "${record.job.job_title}" for ${SNOOZE_DEFAULT_DAYS} days.`,
        {
          id: UNDO_TOAST_ID,
          duration: 8000,
          action: { label: "Undo", onClick: () => void undoJob(record) },
          ...(record.type === "pass" ? { cancel: tellUsWhy(record.job) } : {}),
          onDismiss: releaseRecord,
          onAutoClose: releaseRecord,
        },
      );
    },
    [undoJob, tellUsWhy],
  );

  const handleMoveToSprintFromDialog = () => {
    void handleDismissLockPrompt();
    clearUndo();
    if (recentLockedJobId) {
      setSelectedSprintJobId(recentLockedJobId);
    }
    setSprintFilter("all");
    setMode("sprint");
  };

  const handlePass = useCallback(
    async (job: Job, fromTriage: boolean = false) => {
      markJobMutated(job.job_id);
      recordUndo({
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
        toast.error(err instanceof Error ? err.message : "Failed to update job");
      }
    },
    [markJobMutated, triageJobs, lockedCountToday, recordUndo],
  );

  const handleSnooze = useCallback(
    async (job: Job, fromTriage: boolean = false) => {
      markJobMutated(job.job_id);
      const snoozeUntil = new Date(
        Date.now() + SNOOZE_DEFAULT_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString();

      recordUndo({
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
        toast.error(err instanceof Error ? err.message : "Failed to snooze job");
      }
    },
    [markJobMutated, triageJobs, lockedCountToday, recordUndo],
  );

  const handleLockIn = useCallback(async (job: Job) => {
    markJobMutated(job.job_id);
    // Clear any stale Pass/Snooze undo toast when locking in a role
    clearUndo();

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
      setTargetHitDialog({
        lockedCount: nextLocked,
        reason: "completed",
        remainingTriage: 0,
      });
    } else if (hitTarget && !promptAlreadyDismissedToday) {
      setTargetHitDialog({
        lockedCount: nextLocked,
        reason: "target",
        remainingTriage: remainingTriageCount,
      });
    } else {
      toast.info(`Locked "${job.job_title}" at ${job.company} (${nextLocked}/${dailyApplyGoal} today).`);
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
  }, [markJobMutated, triageJobs, habitState, dailyApplyGoal, clearUndo]);

  const handleUndo = useCallback(() => {
    if (undoRecord) void undoJob(undoRecord);
  }, [undoRecord, undoJob]);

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

      toast.success(`Applied! "${job.job_title}" at ${job.company} logged to Applied.`, {
        action: { label: "Send outreach note", onClick: () => setOutreachJob(job) },
        duration: 10000,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to mark applied");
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

  // Keyboard shortcuts (ignored when typing, with modifier keys or key repeat, and
  // while any dialog, drawer or sheet is open so arrows there never act on the card
  // behind it)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          target.closest("[role=dialog], [role=alertdialog]"))
      ) {
        return;
      }
      // Only visible dialogs count: the phone Apply Kit sheet stays mounted but
      // hidden (lg:hidden) on desktop.
      const openDialog = Array.from(
        document.querySelectorAll<HTMLElement>("[role=dialog], [role=alertdialog], dialog[open]"),
      ).some((el) => el.getClientRects().length > 0);
      if (openDialog) {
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
          clearUndo();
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
        upcomingInterviewsCount={upcomingInterviewsCount}
        onSaveDailyGoal={handleSaveDailyGoal}
        isSavingGoal={isSavingGoal}
        upNextJobs={isGoalReached && !bonusMode ? [] : upNextJobs}
        onSelectSprintJob={(jobId) => setSelectedSprintJobId(jobId)}
      />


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
            clearUndo();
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
            clearUndo();
            setMode("triage");
          }}
        />
      ) : activeSprintJob ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:h-full lg:min-h-0">
          <div className="lg:col-span-7 lg:h-full lg:min-h-0 lg:flex lg:flex-col">
            <ApplySprintCard
              key={activeSprintJob.job_id}
              job={activeSprintJob}
              cardIndex={activeSprintIndex}
              totalInDeck={filteredSprintJobs.length}
              candidateName={candidateProfile.name}
              referenceTimeMs={referenceTimeMs}
              hasApiKey={hasApiKey}
              onTailorNow={handleTailorNow}
              isTailoring={tailoringJobId === activeSprintJob.job_id}
              onPreviewPdf={handlePreviewPdf}
              onMarkApplied={handleMarkApplied}
              isMarkingApplied={applyingJobId === activeSprintJob.job_id}
              onSnooze={(j) => handleSnooze(j, false)}
              onPass={(j) => handlePass(j, false)}
              onOpenIntel={() => setIntelJob(activeSprintJob)}
              onOpenKit={() => setIsKitOpen(true)}
            />
          </div>
          <div className="hidden lg:col-span-5 lg:block lg:h-full lg:min-h-0">
            <ApplyKitPanel
              key={activeSprintJob.job_id}
              job={activeSprintJob}
              candidateProfile={candidateProfile}
              screeningVault={screeningVault}
              onSaveVault={handleSaveVault}
              hasApiKey={hasApiKey}
            />
          </div>
        </div>
      ) : (
        <div className={`${homeCard} mx-auto max-w-xl p-10 text-center`}>
          <span className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Rocket className="size-6" />
          </span>
          <h2 className="text-xl font-bold text-foreground">
            {sprintFilter !== "all" ? "No jobs match this filter" : "No jobs waiting right now"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {sprintFilter !== "all"
              ? "Switch back to Smart to see all your matches."
              : "Find new jobs, or sort the new matches you already have."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            {sprintFilter !== "all" ? (
              <button
                type="button"
                onClick={() => setSprintFilter("all")}
                className="inline-flex h-10 items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
              >
                Show all ({sprintJobs.length})
              </button>
            ) : (
              <>
                {triageJobs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMode("triage")}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border/70 bg-card px-5 text-sm font-semibold text-foreground-secondary hover:bg-surface-raised cursor-pointer"
                  >
                    <Zap className="size-4 text-purple" />
                    Sort new matches ({triageJobs.length})
                  </button>
                )}
                <Link
                  href="/settings?tab=cloud"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  <Sparkles className="size-4" />
                  Find new jobs
                </Link>
              </>
            )}
          </div>
        </div>
      )}
      </div>

      {/* Phones: Apply Kit as a bottom sheet (desktop shows it beside the job) */}
      {activeSprintJob && (
        <AppDialog open={isKitOpen} onOpenChange={setIsKitOpen} size="lg" className="lg:hidden">
          <AppDialogHeader
            icon={<ClipboardList className="size-5" />}
            tone="brand"
            title="Apply Kit"
            description={`Copy your details and answers for ${activeSprintJob.company}`}
          />
          <AppDialogBody className="p-0">
            <ApplyKitPanel
              key={activeSprintJob.job_id}
              variant="sheet"
              job={activeSprintJob}
              candidateProfile={candidateProfile}
              screeningVault={screeningVault}
              onSaveVault={handleSaveVault}
              hasApiKey={hasApiKey}
            />
          </AppDialogBody>
        </AppDialog>
      )}

      {/* Quick Inline PDF Preview Modal */}
      <AppDialog
        open={Boolean(previewModal)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPreviewModal(null);
        }}
        size="xl"
      >
        <AppDialogHeader
          icon={<FileText className="size-5" />}
          tone="neutral"
          title={previewModal ? `PDF Preview — ${previewModal.title}` : "PDF Preview"}
        />
        <AppDialogBody className="bg-surface-raised/80">
          {previewModal?.isLoading ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span>Rendering ATS PDF...</span>
            </div>
          ) : previewModal?.error ? (
            <p className="text-center text-sm text-danger">
              {previewModal.error}
            </p>
          ) : previewModal ? (
            <PdfViewer pdfData={previewModal.pdfData} scale={0.95} />
          ) : null}
        </AppDialogBody>
        <AppDialogFooter>
          <button
            type="button"
            onClick={() => setPreviewModal(null)}
            className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer"
          >
            Close
          </button>
        </AppDialogFooter>
      </AppDialog>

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
        <ConfirmDialog
          open={Boolean(targetHitDialog)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) handleDismissLockPrompt();
          }}
          tone="success"
          eyebrow={
            targetHitDialog.reason === "completed"
              ? "Quick Triage Complete"
              : "Daily Target Hit"
          }
          icon={
            targetHitDialog.reason === "completed" ? (
              <CheckCircle2 className="size-5" />
            ) : (
              <Target className="size-5" />
            )
          }
          title={
            targetHitDialog.reason === "completed"
              ? "All unreviewed matches triaged"
              : `${targetHitDialog.lockedCount} of ${dailyApplyGoal} roles locked in today`
          }
          description={
            targetHitDialog.reason === "completed"
              ? "You’ve cleared your triage queue. Ready to move into your Apply Sprint and submit applications?"
              : "You’ve hit today’s lock-in target. Shall we move straight into your Apply Sprint to submit them now, or keep triaging?"
          }
          confirmLabel="Move to Apply Sprint"
          confirmIcon={<ArrowRight className="size-4" />}
          cancelLabel={
            targetHitDialog.remainingTriage > 0 ? "Keep Triaging" : "Stay Here"
          }
          onConfirm={handleMoveToSprintFromDialog}
          onCancel={handleDismissLockPrompt}
        />
      )}
      {passReasonDialog}
    </div>
  );
}
