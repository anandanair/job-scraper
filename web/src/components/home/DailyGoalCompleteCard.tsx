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
      className="mx-auto max-w-4xl lg:max-h-full lg:overflow-y-auto custom-scrollbar overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm"
    >
      <div className="bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-900 px-8 py-8 text-white">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/20 text-emerald-300 shadow-lg shadow-emerald-950/50">
              <Trophy className="h-7 w-7" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Daily Mission Accomplished
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                {appliedTodayCount} of {dailyApplyGoal} Applications Submitted
              </h2>
              <p className="mt-1 text-sm text-emerald-100/80">
                Small daily reps beat weekend marathons. Your ring is closed for today.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/15 px-4 py-3 text-amber-100">
            <Flame className="h-6 w-6 text-amber-400 fill-amber-400/30" />
            <div>
              <div className="text-base font-extrabold tabular-nums">
                {habitState.current_streak} Day Streak
              </div>
              <div className="flex items-center gap-2 text-[11px] text-amber-200/80">
                <span>Best: {habitState.longest_streak}d</span>
                <span className="inline-flex items-center gap-1 text-rose-200">
                  <Heart
                    className={`h-3 w-3 ${
                      habitState.lives > 0 ? "fill-rose-400 text-rose-300" : "text-slate-400"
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
            <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Applied Today
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {appliedTodayJobs.map((item) => (
                <div
                  key={item.job_id}
                  style={{ animation: "var(--animate-pop-in)" }}
                  className="flex items-center gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/40 px-3.5 py-2.5"
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-xs font-bold text-white ${getCompanyAvatarClass(
                      item.company,
                    )}`}
                  >
                    {getCompanyInitials(item.company)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-zinc-900">
                      {item.company}
                    </p>
                    <p className="truncate text-[11px] text-zinc-600">
                      {item.job_title}
                    </p>
                  </div>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-6">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStartBonusRound}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Apply to 1 More (Bonus)
            </button>

            {triageCount > 0 && (
              <button
                type="button"
                onClick={onSwitchToTriage}
                className="inline-flex items-center gap-2 rounded-xl border border-purple-200 bg-purple-50 px-4 py-2.5 text-sm font-semibold text-purple-800 transition-colors hover:bg-purple-100 cursor-pointer"
              >
                <Zap className="h-4 w-4" />
                Quick Triage ({triageCount})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/jobs/applied"
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50"
            >
              <Briefcase className="h-4 w-4 text-zinc-500" />
              Applied Tracker
            </Link>

            <Link
              href="/analytics"
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50"
            >
              <BarChart3 className="h-4 w-4 text-zinc-500" />
              Analytics
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
