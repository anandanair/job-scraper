"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import {
  ThumbsDown,
  Clock,
  Heart,
  MapPin,
  Briefcase,
  Star,
  ExternalLink,
  CheckCircle2,
  Rocket,
  ArrowRight,
  Check,
  Target,
} from "lucide-react";
import type { Job } from "@/types";
import { classifyAtsEffort } from "@/lib/daily-sprint";
import {
  getCompanyAvatarClass,
  getCompanyInitials,
} from "@/lib/applied-status";
import MarkdownRenderer from "@/components/jobs/MarkdownRenderer";

interface QuickTriageDeckProps {
  jobs: Job[];
  sprintQueuePreview: Job[];
  referenceTimeMs: number;
  lockedCountToday: number;
  dailyApplyGoal: number;
  onPass: (job: Job) => Promise<void>;
  onSnooze: (job: Job) => Promise<void>;
  onLockIn: (job: Job) => Promise<void>;
  onSwitchToSprint: () => void;
}

export function QuickTriageDeck({
  jobs,
  sprintQueuePreview,
  referenceTimeMs,
  lockedCountToday,
  dailyApplyGoal,
  onPass,
  onSnooze,
  onLockIn,
  onSwitchToSprint,
}: QuickTriageDeckProps) {
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);

  const currentJob = jobs[0];

  const lockedSprintPreview = sprintQueuePreview
    .filter((j) => j.is_interested === true)
    .slice(0, 5);
  const isTargetHit = lockedCountToday >= dailyApplyGoal;
  const lockPct = Math.min(
    100,
    Math.round((lockedCountToday / Math.max(1, dailyApplyGoal)) * 100),
  );

  if (!currentJob) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-zinc-200 bg-white p-10 text-center shadow-sm">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-bold text-zinc-900">
          All Caught Up on Quick Triage
        </h2>
        <p className="mt-2 text-sm text-zinc-500">
          Zero unreviewed matches left in your queue. Jump into your Apply Sprint to apply to today’s top roles.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onSwitchToSprint}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
          >
            <Rocket className="h-4 w-4" />
            Go to Apply Sprint
          </button>
          <Link
            href="/jobs/new"
            className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            View New Jobs Feed
          </Link>
        </div>
      </div>
    );
  }

  const effort = classifyAtsEffort(currentJob.application_url, currentJob.provider);
  const totalScore = currentJob.total_score ?? currentJob.resume_score ?? 0;
  const scrapedMs = currentJob.scraped_at
    ? new Date(currentJob.scraped_at).getTime()
    : 0;
  const isFresh =
    scrapedMs > 0 && (referenceTimeMs - scrapedMs) / (1000 * 60 * 60) <= 48;

  const strengths = (
    currentJob.score_breakdown?.key_strengths?.length
      ? currentJob.score_breakdown.key_strengths
      : currentJob.score_breakdown?.matched_skills || []
  ).slice(0, 5);
  const gaps = (currentJob.score_breakdown?.skill_gaps || []).slice(0, 3);

  const swipeIntent =
    dragOffset.x > 65
      ? "lock"
      : dragOffset.x < -65
        ? "pass"
        : dragOffset.y > 65
          ? "snooze"
          : null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a, input, .jd-scroll")) return;
    startPointRef.current = { x: e.clientX, y: e.clientY };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !startPointRef.current) return;
    setDragOffset({
      x: e.clientX - startPointRef.current.x,
      y: Math.max(0, e.clientY - startPointRef.current.y),
    });
  };

  const handlePointerUp = async () => {
    if (!isDragging) return;
    setIsDragging(false);
    startPointRef.current = null;
    const intent = swipeIntent;
    setDragOffset({ x: 0, y: 0 });

    if (intent === "lock") await onLockIn(currentJob);
    else if (intent === "pass") await onPass(currentJob);
    else if (intent === "snooze") await onSnooze(currentJob);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:h-full lg:min-h-0">
      {/* Left: Widescreen Desktop Triage Spotlight Card */}
      <div className="lg:col-span-8 lg:h-full lg:min-h-0 lg:flex lg:flex-col">
        <div className="relative lg:flex-1 lg:min-h-0 lg:flex lg:flex-col pb-2">
          {jobs.length > 1 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 bottom-0 h-5 rounded-b-2xl border border-zinc-200 bg-zinc-100/80"
            />
          )}

          <div
            key={currentJob.job_id}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotate(${dragOffset.x * 0.025}deg)`,
              transition: isDragging ? "none" : "transform 200ms ease-out",
              animation: !isDragging ? "var(--animate-card-enter)" : undefined,
            }}
            className={`relative flex-1 min-h-0 flex flex-col select-none overflow-hidden rounded-2xl border bg-white shadow-md ${
              swipeIntent === "lock"
                ? "border-indigo-400 ring-2 ring-indigo-200"
                : swipeIntent === "pass"
                  ? "border-rose-400 ring-2 ring-rose-200"
                  : swipeIntent === "snooze"
                    ? "border-amber-400 ring-2 ring-amber-200"
                    : "border-zinc-200"
            }`}
          >
            <div className="h-1 w-full shrink-0 bg-gradient-to-r from-purple-500 via-indigo-500 to-sky-500" />

            {swipeIntent && (
              <div
                className={`pointer-events-none absolute right-6 top-6 z-20 rounded-xl border-2 px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wider shadow-sm ${
                  swipeIntent === "lock"
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                    : swipeIntent === "pass"
                      ? "border-rose-600 bg-rose-50 text-rose-700"
                      : "border-amber-600 bg-amber-50 text-amber-700"
                }`}
              >
                {swipeIntent === "lock"
                  ? "Lock into Sprint"
                  : swipeIntent === "pass"
                    ? "Pass"
                    : "Snooze 5d"}
              </div>
            )}

            <div className="flex-1 min-h-0 flex flex-col p-3.5 sm:p-4">
              {/* Top Row */}
              <div className="shrink-0 flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-sm font-extrabold text-white shadow-sm ${getCompanyAvatarClass(
                      currentJob.company,
                    )}`}
                  >
                    {getCompanyInitials(currentJob.company)}
                  </div>
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-purple-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-purple-700 border border-purple-200">
                        {jobs.length} Unreviewed
                      </span>
                      {isFresh && (
                        <span className="rounded-md border border-orange-200 bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-orange-800">
                          🔥 Fresh
                        </span>
                      )}
                      <span className="rounded-md border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700">
                        {effort.badge}
                      </span>
                      {currentJob.customized_resume_id && (
                        <span className="rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                          PDF Ready
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg font-bold text-zinc-900 sm:text-xl leading-snug">
                      {currentJob.job_title}
                    </h2>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-zinc-600">
                      <span className="inline-flex items-center gap-1 font-semibold text-zinc-900">
                        <Briefcase className="h-3.5 w-3.5 text-zinc-400" />
                        {currentJob.company}
                      </span>
                      <span className="inline-flex items-center gap-1 text-zinc-500">
                        <MapPin className="h-3 w-3 text-zinc-400" />
                        {currentJob.location || "Remote"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-0.5 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5">
                  <span className="text-base font-extrabold text-indigo-700 tabular-nums">
                    {totalScore}%
                  </span>
                  <div className="flex items-center gap-1 text-[10px] font-bold text-zinc-500">
                    <span>ATS {currentJob.resume_score ?? totalScore}%</span>
                    {currentJob.dream_score !== null &&
                      currentJob.dream_score !== undefined && (
                        <span className="inline-flex items-center gap-0.5 text-amber-700">
                          · <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                          {currentJob.dream_score}%
                        </span>
                      )}
                  </div>
                </div>
              </div>

              {/* Desktop Side-by-Side Fit + Rendered Markdown JD Preview */}
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12 lg:flex-1 lg:min-h-0">
                <div className="md:col-span-5 flex flex-col min-h-0 space-y-3 rounded-xl border border-zinc-100 bg-zinc-50/70 p-3.5 lg:overflow-y-auto custom-scrollbar">
                  <div>
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      Strengths & Match
                    </p>
                    <ul className="space-y-1.5 text-xs text-zinc-800">
                      {strengths.length > 0 ? (
                        strengths.map((s, idx) => (
                          <li key={`${s}-${idx}`} className="flex items-start gap-1.5">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span>{s}</span>
                          </li>
                        ))
                      ) : (
                        <li className="text-zinc-500">Scored {totalScore}% overall fit.</li>
                      )}
                    </ul>
                  </div>

                  {gaps.length > 0 && (
                    <div className="border-t border-zinc-200/70 pt-2.5">
                      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-700">
                        Gaps Noted
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {gaps.map((g, idx) => (
                          <span
                            key={`${g}-${idx}`}
                            className="rounded-md border border-amber-200 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-900"
                          >
                            • {g}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="md:col-span-7 flex flex-col min-h-0 rounded-xl border border-zinc-200 bg-zinc-50/40 p-3.5 max-md:min-h-[260px]">
                  <div className="mb-2 flex shrink-0 items-center justify-between border-b border-zinc-200/70 pb-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      Role Snapshot
                    </p>
                    <Link
                      href={`/jobs/${currentJob.job_id}?source=${encodeURIComponent("/")}`}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                    >
                      <span>Full Page</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                  <div className="jd-scroll relative flex-1 min-h-0">
                    <div className="max-md:max-h-64 md:absolute md:inset-0 select-text overflow-y-auto custom-scrollbar pr-2">
                      {currentJob.description ? (
                        <MarkdownRenderer content={currentJob.description} compact />
                      ) : (
                        <p className="text-xs text-zinc-400">
                          No description provided.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Desktop Tactile Keycap Action Dock */}
              <div className="mt-2.5 shrink-0 grid grid-cols-3 gap-2.5 border-t border-zinc-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => onPass(currentJob)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs sm:text-sm font-bold text-rose-700 transition-all hover:bg-rose-100 cursor-pointer"
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                  <span>Pass</span>
                  <kbd className="hidden sm:inline rounded border border-rose-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-rose-500">
                    ←
                  </kbd>
                </button>

                <button
                  type="button"
                  onClick={() => onSnooze(currentJob)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs sm:text-sm font-bold text-amber-800 transition-all hover:bg-amber-100 cursor-pointer"
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Snooze 5d</span>
                  <kbd className="hidden sm:inline rounded border border-amber-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-amber-600">
                    ↓
                  </kbd>
                </button>

                <button
                  type="button"
                  onClick={() => onLockIn(currentJob)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs sm:text-sm font-bold text-white shadow-sm transition-all hover:bg-indigo-700 cursor-pointer"
                >
                  <Heart className="h-3.5 w-3.5" />
                  <span>Lock In</span>
                  <kbd className="hidden sm:inline rounded border border-indigo-400 bg-indigo-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    →
                  </kbd>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Unified Daily Target Progress + Live Sprint Queue */}
      <aside className="lg:col-span-4 lg:h-full lg:min-h-0 flex flex-col gap-2.5">
        {/* Daily Lock-In Target Card */}
        <div
          className={`shrink-0 rounded-2xl border p-3.5 shadow-2xs ${
            isTargetHit
              ? "border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50"
              : "border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-purple-50"
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target
                className={`h-4 w-4 ${
                  isTargetHit ? "text-emerald-600" : "text-indigo-600"
                }`}
              />
              <h3 className="text-sm font-bold text-zinc-900">
                Daily Lock-In Target
              </h3>
            </div>
            <span
              className={`text-xs font-extrabold tabular-nums ${
                isTargetHit ? "text-emerald-700" : "text-indigo-700"
              }`}
            >
              {lockedCountToday}/{dailyApplyGoal} locked {isTargetHit ? "✓" : ""}
            </span>
          </div>

          <div
            className={`mt-2.5 h-2.5 w-full overflow-hidden rounded-full ${
              isTargetHit ? "bg-emerald-100" : "bg-indigo-100"
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isTargetHit
                  ? "bg-gradient-to-r from-emerald-500 to-teal-500"
                  : "bg-gradient-to-r from-indigo-600 to-purple-600"
              }`}
              style={{ width: `${lockPct}%` }}
            />
          </div>

          <p className="mt-2 text-xs text-zinc-600">
            {isTargetHit ? (
              <>
                Today’s target is hit! Keep triaging extras or jump into your Apply Sprint.
              </>
            ) : (
              <>
                Lock in{" "}
                <span className="font-semibold text-zinc-900">
                  {Math.max(0, dailyApplyGoal - lockedCountToday)}
                </span>{" "}
                more role{dailyApplyGoal - lockedCountToday === 1 ? "" : "s"} to hit today’s goal.
              </>
            )}
          </p>
        </div>

        {/* Live Locked-In Stack */}
        <div className="lg:flex-1 lg:min-h-0 flex flex-col rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xs">
          <div className="shrink-0 flex items-center justify-between border-b border-zinc-100 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-zinc-900">
                Locked Sprint Queue
              </h3>
              <p className="text-[11px] text-zinc-500">
                Ready to apply right after triage
              </p>
            </div>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 tabular-nums">
              {sprintQueuePreview.filter((j) => j.is_interested === true).length}
            </span>
          </div>

          <div className="mt-2.5 flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1">
            {lockedSprintPreview.length > 0 ? (
              <div className="space-y-2">
                {lockedSprintPreview.map((item) => (
                  <div
                    key={item.job_id}
                    style={{ animation: "var(--animate-pop-in)" }}
                    className="flex items-center gap-2.5 rounded-xl border border-zinc-100 bg-zinc-50/80 px-3 py-2"
                  >
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-[10px] font-bold text-white ${getCompanyAvatarClass(
                        item.company,
                      )}`}
                    >
                      {getCompanyInitials(item.company)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-zinc-900">
                        {item.job_title}
                      </p>
                      <p className="truncate text-[11px] text-zinc-500">
                        {item.company}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-indigo-700 tabular-nums">
                      {item.total_score ?? item.resume_score ?? 0}%
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-4 text-center text-xs text-zinc-400">
                Lock in roles on the left to stack your Apply Sprint queue.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onSwitchToSprint}
            className="mt-3 shrink-0 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-slate-800 cursor-pointer"
          >
            <span>Jump to Apply Sprint Now</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </aside>
    </div>
  );
}
