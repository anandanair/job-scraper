"use client";

import React, { useCallback, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Calendar,
  Check,
  Flame,
  Heart,
  Rocket,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from "lucide-react";
import type { HabitState, Job } from "@/types";
import type { AppliedTodaySummaryItem } from "@/lib/supabase/queries";
import { clampDailyApplyGoal } from "@/lib/daily-sprint";
import { GAMIFICATION_CONFIG } from "@/lib/gamification";
import { getCompanyAvatarClass, getCompanyInitials } from "@/lib/applied-status";
import {
  iconPill,
  popoverPanel,
  sectionLabel,
  segmentItem,
  segmentTrack,
  useDismiss,
} from "@/components/shared/surfaces";

export type HomeMode = "sprint" | "triage";
export type SprintFilter = "all" | "fresh" | "fast";

interface MomentumBarProps {
  mode: HomeMode;
  onModeChange: (mode: HomeMode) => void;
  sprintFilter: SprintFilter;
  onSprintFilterChange: (filter: SprintFilter) => void;
  dailyApplyGoal: number;
  appliedTodayCount: number;
  appliedTodayJobs: AppliedTodaySummaryItem[];
  habitState: HabitState;
  sprintCount: number;
  triageCount: number;
  needsActionCount: number;
  upcomingInterviewsCount: number;
  onSaveDailyGoal: (goal: number) => Promise<void>;
  isSavingGoal: boolean;
  /** Next jobs in the sprint deck (shown as chips in Sprint mode). */
  upNextJobs: Job[];
  onSelectSprintJob: (jobId: string) => void;
}

const GOAL_PRESETS = [1, 3, 5, 10];
const MAX_SLOTS = 8;
const UP_NEXT_CHIPS = 3;

/**
 * Home header: one calm row with today's applied slots, goal editor, streak details,
 * the up-next queue and the Sprint/Triage switch. The navbar already shows the
 * goal count and streak number, so this row only holds what is unique to Home.
 */
export function MomentumBar({
  mode,
  onModeChange,
  sprintFilter,
  onSprintFilterChange,
  dailyApplyGoal,
  appliedTodayCount,
  appliedTodayJobs,
  habitState,
  sprintCount,
  triageCount,
  needsActionCount,
  upcomingInterviewsCount,
  onSaveDailyGoal,
  isSavingGoal,
  upNextJobs,
  onSelectSprintJob,
}: MomentumBarProps) {
  const visibleSlots = Math.min(dailyApplyGoal, MAX_SLOTS);
  const overflowCount = Math.max(0, dailyApplyGoal - visibleSlots);
  // Fewer chips when the needs-you pill takes space, so the row never overflows.
  const chipCount = needsActionCount > 0 || upcomingInterviewsCount > 0 ? UP_NEXT_CHIPS - 1 : UP_NEXT_CHIPS;
  const extraUpNext = Math.max(0, upNextJobs.length - chipCount);

  return (
    <section className="mb-3 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
      {/* Today: applied slots + goal + streak */}
      <div className="flex items-center gap-1.5">
        <span className={`${sectionLabel} pr-0.5`}>Today</span>
        <div
          className="flex items-center gap-1"
          aria-label={`${appliedTodayCount} of ${dailyApplyGoal} applied today`}
        >
          {Array.from({ length: visibleSlots }, (_, idx) => {
            const item = appliedTodayJobs[idx];
            const filled = idx < appliedTodayCount;
            return filled ? (
              <span
                key={`filled-${idx}`}
                title={item ? `${item.company} — ${item.job_title}` : "Applied today"}
                style={{ animation: "var(--animate-pop-in)" }}
                className={`relative flex size-7 items-center justify-center rounded-full bg-linear-to-br text-[10px] font-bold ring-2 ring-background ${getCompanyAvatarClass(
                  item?.company,
                )}`}
              >
                {item ? getCompanyInitials(item.company) : <Check className="size-3.5" />}
                <span className="absolute -right-0.5 -bottom-0.5 flex size-3 items-center justify-center rounded-full bg-success ring-2 ring-background">
                  <Check className="size-2 text-success-foreground" strokeWidth={4} />
                </span>
              </span>
            ) : (
              <span
                key={`empty-${idx}`}
                title={`Application ${idx + 1} of ${dailyApplyGoal}`}
                className="size-7 rounded-full border-2 border-dashed border-border-strong/70"
              />
            );
          })}
          {overflowCount > 0 && (
            <span className="pl-0.5 text-[11px] font-semibold text-subtle-foreground">
              +{overflowCount}
            </span>
          )}
        </div>

        <GoalEditor
          dailyApplyGoal={dailyApplyGoal}
          onSaveDailyGoal={onSaveDailyGoal}
          isSavingGoal={isSavingGoal}
        />
        <StreakDetails habitState={habitState} dailyApplyGoal={dailyApplyGoal} />

        {needsActionCount > 0 && (
          <Link
            href="/jobs/applied?view=needs_action"
            title={`${needsActionCount} application${needsActionCount === 1 ? "" : "s"} need you: follow-ups due, interviews today, or steps to update`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-warning-border bg-warning-soft px-3 text-xs font-semibold text-warning-soft-foreground transition-colors hover:bg-warning/15"
          >
            <Bell className="size-3.5" />
            {needsActionCount} need{needsActionCount === 1 ? "s" : ""} you
          </Link>
        )}
        {upcomingInterviewsCount > 0 && (
          <Link
            href="/jobs/applied"
            title={`${upcomingInterviewsCount} interview${upcomingInterviewsCount === 1 ? "" : "s"} this week`}
            className="inline-flex h-9 items-center gap-1 rounded-full border border-success-border bg-success-soft px-3 text-xs font-semibold text-success-soft-foreground transition-colors hover:bg-success/15"
          >
            <Calendar className="size-3.5" />
            {upcomingInterviewsCount}
          </Link>
        )}
      </div>

      {/* Up next (Sprint only, wide screens) */}
      {mode === "sprint" && upNextJobs.length > 0 && (
        <div className="hidden min-w-0 flex-1 items-center gap-1.5 overflow-hidden xl:flex">
          <span className="h-5 w-px shrink-0 bg-border" aria-hidden />
          <span className={`${sectionLabel} shrink-0 pl-1.5`}>Up next</span>
          {upNextJobs.slice(0, chipCount).map((job) => {
            const score = job.total_score ?? job.resume_score ?? 0;
            return (
              <button
                key={job.job_id}
                type="button"
                onClick={() => onSelectSprintJob(job.job_id)}
                title={`${job.job_title} at ${job.company}`}
                className="group flex h-9 min-w-0 max-w-[180px] shrink-0 items-center gap-2 rounded-full border border-border/70 bg-card py-1 pl-1 pr-3 text-left transition-all hover:border-primary-border hover:shadow-xs cursor-pointer"
              >
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-full bg-linear-to-br text-[10px] font-bold ${getCompanyAvatarClass(
                    job.company,
                  )}`}
                >
                  {getCompanyInitials(job.company)}
                </span>
                <span className="min-w-0 truncate text-xs font-semibold text-foreground-secondary group-hover:text-foreground">
                  {job.company}
                </span>
                <span className="shrink-0 text-[11px] font-bold tabular-nums text-primary">
                  {score}%
                </span>
              </button>
            );
          })}
          {extraUpNext > 0 && (
            <span className="shrink-0 text-xs font-medium text-subtle-foreground">
              +{extraUpNext}
            </span>
          )}
        </div>
      )}

      {/* Filters + mode switch */}
      <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between sm:ml-auto">
        {mode === "sprint" && (
          <div className={segmentTrack} role="group" aria-label="Filter jobs">
            {(
              [
                { id: "all", label: "Smart", icon: Sparkles },
                { id: "fresh", label: "Fresh", icon: Flame },
                { id: "fast", label: "Fast", icon: Zap },
              ] as const
            ).map((pill) => {
              const Icon = pill.icon;
              const active = sprintFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSprintFilterChange(pill.id)}
                  className={segmentItem(active)}
                  title={
                    pill.id === "all"
                      ? "Best matches first"
                      : pill.id === "fresh"
                        ? "Posted in the last 48 hours"
                        : "Quick application forms"
                  }
                >
                  <Icon className={`size-3.5 ${active ? "text-primary" : ""}`} />
                  <span className="max-sm:sr-only">{pill.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className={segmentTrack} role="group" aria-label="Home mode">
          <button
            type="button"
            aria-pressed={mode === "sprint"}
            onClick={() => onModeChange("sprint")}
            className={segmentItem(mode === "sprint")}
            title="Apply to your best matches"
          >
            <Rocket className={`size-3.5 ${mode === "sprint" ? "text-primary" : ""}`} />
            Sprint
            <span className="rounded-full bg-muted px-1.5 text-[10px] font-bold tabular-nums text-muted-foreground">
              {sprintCount}
            </span>
          </button>
          <button
            type="button"
            aria-pressed={mode === "triage"}
            onClick={() => onModeChange("triage")}
            className={segmentItem(mode === "triage")}
            title="Quickly sort new matches"
          >
            <Zap className={`size-3.5 ${mode === "triage" ? "text-purple" : ""}`} />
            Triage
            <span className="rounded-full bg-muted px-1.5 text-[10px] font-bold tabular-nums text-muted-foreground">
              {triageCount}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}

function GoalEditor({
  dailyApplyGoal,
  onSaveDailyGoal,
  isSavingGoal,
}: {
  dailyApplyGoal: number;
  onSaveDailyGoal: (goal: number) => Promise<void>;
  isSavingGoal: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [customGoal, setCustomGoal] = useState(String(dailyApplyGoal));
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const save = async (next: number) => {
    const clamped = clampDailyApplyGoal(next);
    setCustomGoal(String(clamped));
    await onSaveDailyGoal(clamped);
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => {
          setCustomGoal(String(dailyApplyGoal));
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        title="Change daily goal"
        aria-label="Change daily goal"
        className={iconPill}
      >
        <SlidersHorizontal className="size-4" />
      </button>

      {open && (
        <div
          style={{ animation: "var(--animate-pop-in)" }}
          className={`${popoverPanel} absolute left-0 top-full z-40 mt-2 w-72 p-4`}
        >
          <div className="mb-3 flex items-center gap-2">
            <Target className="size-4 text-primary" />
            <span className="text-sm font-semibold">Daily goal</span>
            <span className="ml-auto text-[11px] text-subtle-foreground">1–20 a day</span>
          </div>
          <div className={`${segmentTrack} mb-3 w-full justify-between`}>
            {GOAL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={isSavingGoal}
                onClick={() => save(preset)}
                className={`${segmentItem(dailyApplyGoal === preset)} flex-1 justify-center`}
              >
                {preset}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save(Number.parseInt(customGoal, 10));
            }}
            className="flex items-center gap-2"
          >
            <input
              type="number"
              min={1}
              max={20}
              value={customGoal}
              onChange={(e) => setCustomGoal(e.target.value)}
              className="h-9 w-20 rounded-full border border-input bg-card px-3 text-sm font-semibold text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
              aria-label="Custom daily goal"
            />
            <button
              type="submit"
              disabled={isSavingGoal}
              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
            >
              <Check className="size-3.5" />
              {isSavingGoal ? "Saving..." : "Save goal"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function StreakDetails({
  habitState,
  dailyApplyGoal,
}: {
  habitState: HabitState;
  dailyApplyGoal: number;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const { maxLives, reviewsRequiredForLife } = GAMIFICATION_CONFIG.lives;
  const lockedToday = habitState.locked_count_today ?? 0;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title="Streak lives and details"
        className="inline-flex h-9 items-center gap-1 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
      >
        {Array.from({ length: maxLives }, (_, i) => (
          <Heart
            key={i}
            className={`size-3.5 ${i < habitState.lives ? "fill-danger text-danger" : "text-subtle-foreground"}`}
          />
        ))}
        <span className="sr-only">
          {habitState.lives} of {maxLives} streak lives
        </span>
      </button>

      {open && (
        <div
          style={{ animation: "var(--animate-pop-in)" }}
          className={`${popoverPanel} absolute left-0 top-full z-40 mt-2 w-72 overflow-hidden`}
        >
          <div className="flex items-center gap-3 border-b border-border/70 px-4 py-3">
            <span className="flex size-9 items-center justify-center rounded-full bg-streak-soft">
              <Flame className="size-5 fill-streak/40 text-streak" />
            </span>
            <div>
              <p className="text-sm font-bold tabular-nums">
                {habitState.current_streak} day streak
              </p>
              <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Trophy className="size-3" /> Best: {habitState.longest_streak} day{habitState.longest_streak === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <div className="space-y-3 px-4 py-3 text-xs">
            <div className="flex items-start gap-2.5">
              <Shield className="mt-0.5 size-4 shrink-0 text-danger" />
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <p className="font-semibold">Streak lives</p>
                  <span className="flex gap-0.5">
                    {Array.from({ length: maxLives }, (_, i) => (
                      <Heart
                        key={i}
                        className={`size-3.5 ${i < habitState.lives ? "fill-danger text-danger" : "text-subtle-foreground"}`}
                      />
                    ))}
                  </span>
                </div>
                <p className="mt-0.5 text-muted-foreground">
                  A life saves your streak on a day you miss. Review {reviewsRequiredForLife}+ jobs in
                  a day to earn one.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <Target className="size-4 shrink-0 text-primary" />
              <p className="flex-1 font-semibold">Locked in today</p>
              <span className="font-bold tabular-nums text-foreground-secondary">
                {lockedToday}/{dailyApplyGoal}
              </span>
            </div>
            <p className="border-t border-border/70 pt-2.5 text-muted-foreground">
              Apply to at least 1 job a day to keep your streak going.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
