"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Flame,
  Zap,
  Rocket,
  Clock,
  Calendar,
  SlidersHorizontal,
  Heart,
  Check,
  CheckCircle2,
  Target,
  Trophy,
} from "lucide-react";
import type { HabitState } from "@/types";
import type { AppliedTodaySummaryItem } from "@/lib/supabase/queries";
import { clampDailyApplyGoal } from "@/lib/daily-sprint";
import { GAMIFICATION_CONFIG } from "@/lib/gamification";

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
  dueFollowUpsCount: number;
  upcomingInterviewsCount: number;
  onSaveDailyGoal: (goal: number) => Promise<void>;
  isSavingGoal: boolean;
}

const GOAL_PRESETS = [1, 3, 5, 10];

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
  dueFollowUpsCount,
  upcomingInterviewsCount,
  onSaveDailyGoal,
  isSavingGoal,
}: MomentumBarProps) {
  const [isGoalMenuOpen, setIsGoalMenuOpen] = useState(false);
  const [isStreakOpen, setIsStreakOpen] = useState(false);
  const [customGoalInput, setCustomGoalInput] = useState(String(dailyApplyGoal));

  const isGoalHit = appliedTodayCount >= dailyApplyGoal;
  const visibleSlots = Math.min(dailyApplyGoal, 8);
  const overflowCount = Math.max(0, dailyApplyGoal - visibleSlots);
  const lockedCountToday = habitState.locked_count_today ?? 0;

  const handleSelectGoal = async (nextGoal: number) => {
    const clamped = clampDailyApplyGoal(nextGoal);
    setCustomGoalInput(String(clamped));
    await onSaveDailyGoal(clamped);
    setIsGoalMenuOpen(false);
  };

  return (
    <section className="mb-2.5 shrink-0 overflow-visible rounded-2xl border border-slate-800/80 bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 px-3.5 py-2 text-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Compact Mission Button + Visual Slots + Streak Hover Pill */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Today's Apply Mission + Inline Target Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setCustomGoalInput(String(dailyApplyGoal));
                setIsGoalMenuOpen((v) => !v);
                setIsStreakOpen(false);
              }}
              className="group flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-left transition-all hover:border-indigo-400/50 hover:bg-white/15 cursor-pointer"
              title="Click to adjust your daily application target"
            >
              <span
                className={`flex h-6 min-w-[2.25rem] items-center justify-center rounded-md px-1.5 text-xs font-extrabold tabular-nums ${
                  isGoalHit
                    ? "bg-emerald-500 text-white"
                    : "bg-indigo-500/35 text-indigo-100 border border-indigo-400/40"
                }`}
              >
                {appliedTodayCount}/{dailyApplyGoal}
              </span>
              <span className="text-xs font-bold text-white whitespace-nowrap">
                {isGoalHit ? "Mission Done" : "Daily Goal"}
              </span>
              <SlidersHorizontal className="h-3 w-3 text-slate-400 group-hover:text-indigo-300" />
            </button>

            {isGoalMenuOpen && (
              <div className="absolute left-0 top-full z-40 mt-2 w-72 rounded-xl border border-zinc-200 bg-white p-4 text-zinc-900 shadow-2xl">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-900">
                    Daily Apply Commitment
                  </span>
                  <span className="text-[11px] text-zinc-400">1–20 / day</span>
                </div>
                <div className="mb-3 grid grid-cols-4 gap-1.5">
                  {GOAL_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={isSavingGoal}
                      onClick={() => handleSelectGoal(preset)}
                      className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        dailyApplyGoal === preset
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100"
                      }`}
                    >
                      {preset}/day
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSelectGoal(Number.parseInt(customGoalInput, 10));
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={customGoalInput}
                    onChange={(e) => setCustomGoalInput(e.target.value)}
                    className="w-20 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-semibold text-zinc-900 focus:border-indigo-500 focus:outline-none"
                    aria-label="Custom daily application goal"
                  />
                  <button
                    type="submit"
                    disabled={isSavingGoal}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {isSavingGoal ? "Saving..." : "Set Target"}
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Compact Visual Mission Slots */}
          <div className="hidden xl:flex items-center gap-1">
            {Array.from({ length: visibleSlots }, (_, idx) => {
              const appliedItem = appliedTodayJobs[idx];
              const isFilled = idx < appliedTodayCount;
              return isFilled ? (
                <div
                  key={`slot-filled-${idx}`}
                  style={{ animation: "var(--animate-pop-in)" }}
                  title={
                    appliedItem
                      ? `${appliedItem.company} — ${appliedItem.job_title}`
                      : "Application submitted today"
                  }
                  className="inline-flex h-6 max-w-[96px] items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-1.5 text-[10px] font-semibold text-emerald-200"
                >
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                  <span className="truncate">
                    {appliedItem?.company || `#${idx + 1}`}
                  </span>
                </div>
              ) : (
                <div
                  key={`slot-empty-${idx}`}
                  title={`Open slot ${idx + 1}`}
                  className="h-6 w-5 rounded-md border border-dashed border-white/20 bg-white/[0.04]"
                />
              );
            })}
            {overflowCount > 0 && (
              <span className="text-[10px] font-semibold text-slate-400 pl-0.5">
                +{overflowCount}
              </span>
            )}
          </div>

          {/* Sleek Streak Pill with Rich Hover Card */}
          <div
            className="relative"
            onMouseEnter={() => setIsStreakOpen(true)}
            onMouseLeave={() => setIsStreakOpen(false)}
          >
            <button
              type="button"
              onClick={() => {
                setIsStreakOpen((v) => !v);
                setIsGoalMenuOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                habitState.current_streak > 0
                  ? "border-amber-400/45 bg-gradient-to-r from-amber-500/20 to-orange-500/15 text-amber-100 hover:border-amber-300/70"
                  : "border-white/15 bg-white/8 text-slate-200 hover:bg-white/15"
              }`}
            >
              <Flame
                className={`h-3.5 w-3.5 shrink-0 ${
                  habitState.current_streak > 0
                    ? "text-amber-400 fill-amber-400/40"
                    : "text-slate-400"
                }`}
              />
              <span className="tabular-nums">{habitState.current_streak}d Streak</span>
              <span className="ml-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold text-rose-200/90">
                <Heart
                  className={`h-2.5 w-2.5 ${
                    habitState.lives > 0 ? "fill-rose-400 text-rose-300" : "text-slate-500"
                  }`}
                />
                {habitState.lives}
              </span>
            </button>

            {isStreakOpen && (
              <div className="absolute left-0 top-full z-40 pt-2 w-72">
                <div
                  style={{ animation: "var(--animate-pop-in)" }}
                  className="overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl"
                >
                  <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-amber-950 px-4 py-3 text-white">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Flame className="h-4 w-4 text-amber-400 fill-amber-400/40" />
                        <span className="text-sm font-extrabold tabular-nums">
                          {habitState.current_streak} Day Streak
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                        <Trophy className="h-2.5 w-2.5" />
                        Best {habitState.longest_streak}d
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3 p-4 text-xs">
                    {/* Lives Row */}
                    <div className="flex items-center justify-between rounded-xl border border-rose-100 bg-rose-50/60 px-3 py-2">
                      <div>
                        <p className="font-bold text-zinc-900">Streak Lives</p>
                        <p className="text-[11px] text-zinc-500">
                          Review {GAMIFICATION_CONFIG.lives.reviewsRequiredForLife}+ jobs/day to earn +1
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        {Array.from(
                          { length: GAMIFICATION_CONFIG.lives.maxLives },
                          (_, i) => (
                            <Heart
                              key={`life-${i}`}
                              className={`h-4 w-4 ${
                                i < habitState.lives
                                  ? "fill-rose-500 text-rose-500"
                                  : "text-zinc-300"
                              }`}
                            />
                          ),
                        )}
                      </div>
                    </div>

                    {/* Locked Today Row */}
                    <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <Target className="h-3.5 w-3.5 text-indigo-600" />
                        <span className="font-semibold text-zinc-800">Locked Today</span>
                      </div>
                      <span className="font-extrabold text-indigo-700 tabular-nums">
                        {lockedCountToday}/{dailyApplyGoal}
                      </span>
                    </div>

                    <p className="text-[11px] leading-relaxed text-zinc-500">
                      Submit at least <strong>1 application</strong> daily to extend your streak. Lives automatically protect missed days.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Urgent Notification Badges (Only shown when > 0) */}
          {dueFollowUpsCount > 0 && (
            <Link
              href="/jobs/applied?followUpOnly=true"
              className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30"
              title="Follow-ups due"
            >
              <Clock className="h-3 w-3 text-rose-300" />
              <span>{dueFollowUpsCount}</span>
            </Link>
          )}
          {upcomingInterviewsCount > 0 && (
            <Link
              href="/jobs/applied"
              className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30"
              title="Upcoming interviews"
            >
              <Calendar className="h-3 w-3 text-emerald-300" />
              <span>{upcomingInterviewsCount}</span>
            </Link>
          )}
        </div>

        {/* Right: Feed Mix (in Sprint mode) + Mode Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          {mode === "sprint" && (
            <div className="inline-flex items-center rounded-xl border border-white/15 bg-black/25 p-0.5">
              {(
                [
                  { id: "all", label: "Smart" },
                  { id: "fresh", label: "🔥 Fresh" },
                  { id: "fast", label: "⚡ Fast" },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => onSprintFilterChange(pill.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                    sprintFilter === pill.id
                      ? "bg-indigo-500 text-white shadow-2xs"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex rounded-xl border border-white/15 bg-black/25 p-0.5">
            <button
              type="button"
              onClick={() => onModeChange("sprint")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                mode === "sprint"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Rocket className="h-3.5 w-3.5 text-indigo-600" />
              <span>Sprint</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums ${
                  mode === "sprint"
                    ? "bg-indigo-100 text-indigo-700"
                    : "bg-white/10 text-slate-200"
                }`}
              >
                {sprintCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onModeChange("triage")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                mode === "triage"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Zap className="h-3.5 w-3.5 text-purple-600" />
              <span>Triage</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums ${
                  mode === "triage"
                    ? "bg-purple-100 text-purple-700"
                    : "bg-white/10 text-slate-200"
                }`}
              >
                {triageCount}
              </span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
