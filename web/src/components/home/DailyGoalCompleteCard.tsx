"use client";

import React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Flame,
  Plus,
  Zap,
  BarChart3,
  Briefcase,
  Heart,
  Trophy,
} from "lucide-react";
import type { HabitState } from "@/types";
import type { AppliedTodaySummaryItem } from "@/lib/supabase/queries";
import { GAMIFICATION_CONFIG } from "@/lib/gamification";
import {
  getCompanyAvatarClass,
  getCompanyInitials,
} from "@/lib/applied-status";

interface DailyGoalCompleteCardProps {
  dailyApplyGoal: number;
  appliedTodayCount: number;
  appliedTodayJobs: AppliedTodaySummaryItem[];
  habitState: HabitState;
  triageCount: number;
  onStartBonusRound: () => void;
  onSwitchToTriage: () => void;
}

export function DailyGoalCompleteCard({
  dailyApplyGoal,
  appliedTodayCount,
  appliedTodayJobs,
  habitState,
  triageCount,
  onStartBonusRound,
  onSwitchToTriage,
}: DailyGoalCompleteCardProps) {
  return (
    <div
      style={{ animation: "var(--animate-card-enter)" }}
      className="mx-auto max-w-4xl lg:max-h-full lg:overflow-y-auto custom-scrollbar overflow-hidden rounded-2xl border border-success-border bg-card shadow-sm"
    >
      <div className="border-b border-hero-emerald-border bg-linear-to-r from-hero-emerald-start via-hero-emerald-mid to-hero-emerald-end px-8 py-8 text-foreground">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-success-border bg-success-soft text-success shadow-lg shadow-success/20">
              <Trophy className="h-7 w-7" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-success-soft-foreground">
                Daily Mission Accomplished
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                {appliedTodayCount} of {dailyApplyGoal} Applications Submitted
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Small daily reps beat weekend marathons. Your ring is closed for today.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-warning-border bg-warning-soft px-4 py-3 text-warning-soft-foreground">
            <Flame className="h-6 w-6 text-warning fill-warning/30" />
            <div>
              <div className="text-base font-extrabold tabular-nums">
                {habitState.current_streak} Day Streak
              </div>
              <div className="flex items-center gap-2 text-[11px] text-warning-soft-foreground/80">
                <span>Best: {habitState.longest_streak}d</span>
                <span className="inline-flex items-center gap-1 text-danger-soft-foreground">
                  <Heart
                    className={`h-3 w-3 ${
                      habitState.lives > 0 ? "fill-danger text-danger-soft-foreground" : "text-subtle-foreground"
                    }`}
                  />
                  {habitState.lives}/{GAMIFICATION_CONFIG.lives.maxLives}{" "}
                  {habitState.lives === 1 ? "Life" : "Lives"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="p-8">
        {appliedTodayJobs.length > 0 && (
          <div>
            <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-subtle-foreground">
              Applied Today
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {appliedTodayJobs.map((item) => (
                <div
                  key={item.job_id}
                  style={{ animation: "var(--animate-pop-in)" }}
                  className="flex items-center gap-3 rounded-xl border border-success-border/80 bg-success-soft/40 px-3.5 py-2.5"
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-xs font-bold ${getCompanyAvatarClass(
                      item.company,
                    )}`}
                  >
                    {getCompanyInitials(item.company)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-foreground">
                      {item.company}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {item.job_title}
                    </p>
                  </div>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStartBonusRound}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Apply to 1 More (Bonus)
            </button>

            {triageCount > 0 && (
              <button
                type="button"
                onClick={onSwitchToTriage}
                className="inline-flex items-center gap-2 rounded-xl border border-purple-border bg-purple-soft px-4 py-2.5 text-sm font-semibold text-purple-soft-foreground transition-colors hover:bg-purple/12 cursor-pointer"
              >
                <Zap className="h-4 w-4" />
                Quick Triage ({triageCount})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/jobs/applied"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground-secondary transition-colors hover:bg-muted"
            >
              <Briefcase className="h-4 w-4 text-muted-foreground" />
              Applied Tracker
            </Link>

            <Link
              href="/analytics"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground-secondary transition-colors hover:bg-muted"
            >
              <BarChart3 className="h-4 w-4 text-muted-foreground" />
              Analytics
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
