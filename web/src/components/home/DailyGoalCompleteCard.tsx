"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, Briefcase, Check, Flame, Heart, Plus, Trophy, Zap } from "lucide-react";
import type { HabitState } from "@/types";
import type { AppliedTodaySummaryItem } from "@/lib/supabase/queries";
import { GAMIFICATION_CONFIG } from "@/lib/gamification";
import { getCompanyAvatarClass, getCompanyInitials } from "@/lib/applied-status";
import { homeCard, sectionLabel } from "@/components/shared/surfaces";

interface DailyGoalCompleteCardProps {
  dailyApplyGoal: number;
  appliedTodayCount: number;
  appliedTodayJobs: AppliedTodaySummaryItem[];
  habitState: HabitState;
  triageCount: number;
  onStartBonusRound: () => void;
  onSwitchToTriage: () => void;
}

/** Shown once today's goal is reached: a short, calm win screen that invites coming back tomorrow. */
export function DailyGoalCompleteCard({
  dailyApplyGoal,
  appliedTodayCount,
  appliedTodayJobs,
  habitState,
  triageCount,
  onStartBonusRound,
  onSwitchToTriage,
}: DailyGoalCompleteCardProps) {
  const streak = habitState.current_streak;
  const { maxLives } = GAMIFICATION_CONFIG.lives;
  const isNewBest = streak > 1 && streak >= habitState.longest_streak;

  return (
    <div
      style={{ animation: "var(--animate-card-enter)" }}
      className={`${homeCard} custom-scrollbar mx-auto max-w-2xl px-6 py-10 text-center sm:px-10 lg:max-h-full lg:overflow-y-auto`}
    >
      {/* Closed ring */}
      <div className="relative mx-auto mb-5 size-20">
        <span className="goal-pulse absolute inset-0 rounded-full" aria-hidden />
        <span className="relative flex size-20 items-center justify-center rounded-full border-4 border-success bg-success-soft">
          <Check className="size-9 text-success" strokeWidth={3} />
        </span>
      </div>

      <p className="text-xs font-semibold uppercase tracking-wider text-success">Today&apos;s goal done</p>
      <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
        You applied to {appliedTodayCount} job{appliedTodayCount === 1 ? "" : "s"} today
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Small steps every day add up. Come back tomorrow to keep it going.
      </p>

      {/* Streak */}
      <div className="mx-auto mt-6 inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-full border border-streak-border bg-streak-soft px-5 py-2.5 text-sm text-streak-soft-foreground">
        <span className="inline-flex items-center gap-1.5 font-bold tabular-nums">
          <Flame className="size-4 fill-streak/40 text-streak" />
          {streak} day streak
        </span>
        <span className="inline-flex items-center gap-1 text-xs">
          <Trophy className="size-3.5" />
          {isNewBest ? "New best!" : `Best: ${habitState.longest_streak} day${habitState.longest_streak === 1 ? "" : "s"}`}
        </span>
        <span className="inline-flex items-center gap-0.5" title={`${habitState.lives} of ${maxLives} streak lives`}>
          {Array.from({ length: maxLives }, (_, i) => (
            <Heart
              key={i}
              className={`size-3.5 ${i < habitState.lives ? "fill-danger text-danger" : "text-subtle-foreground"}`}
            />
          ))}
        </span>
      </div>

      {/* Applied today */}
      {appliedTodayJobs.length > 0 && (
        <div className="mt-8 text-left">
          <h3 className={`${sectionLabel} mb-2 text-center`}>
            Applied today · {appliedTodayCount}/{dailyApplyGoal}
          </h3>
          <ul className="overflow-hidden rounded-xl border border-border/70">
            {appliedTodayJobs.map((item) => (
              <li
                key={item.job_id}
                className="flex items-center gap-3 border-b border-border/60 px-3.5 py-2.5 last:border-b-0"
              >
                <span
                  className={`flex size-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br text-[10px] font-bold ${getCompanyAvatarClass(
                    item.company,
                  )}`}
                >
                  {getCompanyInitials(item.company)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-foreground">{item.job_title}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{item.company}</p>
                </div>
                <Check className="size-4 shrink-0 text-success" strokeWidth={3} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Next steps */}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={onStartBonusRound}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 cursor-pointer"
        >
          <Plus className="size-4" />
          Apply to one more
        </button>
        {triageCount > 0 && (
          <button
            type="button"
            onClick={onSwitchToTriage}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border/70 bg-card px-5 text-sm font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer"
          >
            <Zap className="size-4 text-purple" />
            Sort new matches ({triageCount})
          </button>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-muted-foreground">
        <Link href="/jobs/applied" className="inline-flex items-center gap-1.5 hover:text-foreground">
          <Briefcase className="size-3.5" />
          See applied jobs
          <ArrowRight className="size-3" />
        </Link>
        <Link href="/analytics" className="inline-flex items-center gap-1.5 hover:text-foreground">
          <BarChart3 className="size-3.5" />
          See your progress
          <ArrowRight className="size-3" />
        </Link>
      </div>
    </div>
  );
}
