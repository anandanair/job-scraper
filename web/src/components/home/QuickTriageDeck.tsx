"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck,
  Flame,
  Heart,
  MapPin,
  Rocket,
  Star,
  Target,
  ThumbsDown,
} from "lucide-react";
import { CAN_GET_IT, WHAT_YOU_WANT } from "@/lib/plan/labels";
import type { Job } from "@/types";
import { classifyAtsEffort } from "@/lib/daily-sprint";
import { getCompanyAvatarClass, getCompanyInitials } from "@/lib/applied-status";
import MarkdownRenderer from "@/components/jobs/MarkdownRenderer";
import { homeCard, sectionLabel } from "@/components/shared/surfaces";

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

const SWIPE_THRESHOLD = 65;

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
  const lockedJobs = sprintQueuePreview.filter((j) => j.is_interested === true);

  if (!currentJob) {
    return (
      <div className={`${homeCard} mx-auto max-w-xl p-10 text-center`}>
        <span className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-success-soft text-success">
          <CheckCircle2 className="size-6" />
        </span>
        <h2 className="text-xl font-bold text-foreground">All caught up</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          You&apos;ve sorted every new match. Time to apply to the ones you locked in.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={onSwitchToSprint}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
          >
            <Rocket className="size-4" />
            Start applying
          </button>
          <Link
            href="/jobs/new"
            className="inline-flex h-10 items-center rounded-full border border-border/70 bg-card px-5 text-sm font-semibold text-foreground-secondary hover:bg-surface-raised"
          >
            See new jobs
          </Link>
        </div>
      </div>
    );
  }

  const effort = classifyAtsEffort(currentJob.application_url, currentJob.provider);
  const totalScore = currentJob.total_score ?? currentJob.resume_score ?? 0;
  const scrapedMs = currentJob.scraped_at ? new Date(currentJob.scraped_at).getTime() : 0;
  const isFresh = scrapedMs > 0 && (referenceTimeMs - scrapedMs) / (1000 * 60 * 60) <= 48;

  const strengths = (
    currentJob.score_breakdown?.key_strengths?.length
      ? currentJob.score_breakdown.key_strengths
      : currentJob.score_breakdown?.matched_skills || []
  ).slice(0, 5);
  const gaps = (currentJob.score_breakdown?.skill_gaps || []).slice(0, 3);

  const swipeIntent =
    dragOffset.x > SWIPE_THRESHOLD
      ? "lock"
      : dragOffset.x < -SWIPE_THRESHOLD
        ? "pass"
        : dragOffset.y > SWIPE_THRESHOLD
          ? "snooze"
          : null;

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest("button, a, input, .jd-scroll")) return;
    startPointRef.current = { x: e.clientX, y: e.clientY };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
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
    <div className="grid grid-cols-1 gap-4 lg:h-full lg:min-h-0 lg:grid-cols-12">
      {/* Job card */}
      <div className="lg:col-span-8 lg:h-full lg:min-h-0">
        <article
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
          className={`${homeCard} relative flex select-none flex-col overflow-clip lg:h-full lg:min-h-0 ${
            swipeIntent === "lock"
              ? "ring-2 ring-primary/50"
              : swipeIntent === "pass"
                ? "ring-2 ring-danger/50"
                : swipeIntent === "snooze"
                  ? "ring-2 ring-warning/50"
                  : ""
          }`}
        >
          {swipeIntent && (
            <div
              className={`pointer-events-none absolute right-5 top-5 z-20 rounded-full px-3.5 py-1.5 text-xs font-bold shadow-sm ${
                swipeIntent === "lock"
                  ? "bg-primary text-primary-foreground"
                  : swipeIntent === "pass"
                    ? "bg-danger text-danger-foreground"
                    : "bg-warning text-warning-foreground"
              }`}
            >
              {swipeIntent === "lock" ? "Lock in" : swipeIntent === "pass" ? "Not interested" : "Hide 5 days"}
            </div>
          )}

          {/* Header */}
          <header className="flex shrink-0 items-start justify-between gap-3 px-4 pt-4 sm:px-5">
            <div className="flex min-w-0 items-start gap-3">
              <div
                className={`flex size-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-sm font-bold ${getCompanyAvatarClass(
                  currentJob.company,
                )}`}
              >
                {getCompanyInitials(currentJob.company)}
              </div>
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-semibold text-muted-foreground">
                  <span className="tabular-nums text-purple">{jobs.length} to review</span>
                  {isFresh && (
                    <span className="inline-flex items-center gap-1 text-orange">
                      <Flame className="size-3" /> New
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`size-1.5 rounded-full ${
                        effort.tier === "fast"
                          ? "bg-success"
                          : effort.tier === "long"
                            ? "bg-warning"
                            : "bg-subtle-foreground"
                      }`}
                    />
                    {effort.badge}
                  </span>
                  {currentJob.customized_resume_id && (
                    <span className="inline-flex items-center gap-1 text-success">
                      <FileCheck className="size-3" /> Resume ready
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-bold leading-snug tracking-tight text-foreground sm:text-xl">
                  {currentJob.job_title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-semibold text-foreground-secondary">
                    <Briefcase className="size-3.5 text-subtle-foreground" />
                    {currentJob.company}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5 text-subtle-foreground" />
                    {currentJob.location || "Remote"}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-end">
              <span className="text-2xl font-extrabold tabular-nums text-foreground">{totalScore}%</span>
              <span className="flex items-center gap-1 text-[10px] font-semibold text-muted-foreground">
                <span title={CAN_GET_IT}>{currentJob.resume_score ?? totalScore}%</span>
                {currentJob.dream_score !== null && currentJob.dream_score !== undefined && (
                  <span title={WHAT_YOU_WANT} className="inline-flex items-center gap-0.5">
                    · <Star className="size-2.5 fill-warning text-warning" />
                    {currentJob.dream_score}%
                  </span>
                )}
              </span>
            </div>
          </header>

          {/* Body: fit summary + job description */}
          <div className="grid grid-cols-1 gap-5 px-4 py-4 sm:px-5 md:grid-cols-12 lg:min-h-0 lg:flex-1">
            <div className="custom-scrollbar space-y-5 md:col-span-5 lg:min-h-0 lg:overflow-y-auto">
              <section className="border-l-2 border-success/70 pl-3.5">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <CheckCircle2 className="size-3.5 text-success" />
                  Why you fit
                </h3>
                <ul className="space-y-1.5 text-[13px] leading-relaxed text-foreground-secondary">
                  {strengths.length > 0 ? (
                    strengths.map((s, idx) => (
                      <li key={`${s}-${idx}`} className="flex items-start gap-2">
                        <Check className="mt-1 size-3 shrink-0 text-success" strokeWidth={3} />
                        <span>{s}</span>
                      </li>
                    ))
                  ) : (
                    <li className="text-muted-foreground">Scored {totalScore}% overall.</li>
                  )}
                </ul>
              </section>

              {gaps.length > 0 && (
                <section className="border-l-2 border-warning/70 pl-3.5">
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <AlertTriangle className="size-3.5 text-warning" />
                    Watch out
                  </h3>
                  <ul className="space-y-1.5 text-[13px] leading-relaxed text-foreground-secondary">
                    {gaps.map((g, idx) => (
                      <li key={`${g}-${idx}`} className="flex items-start gap-2">
                        <span className="mt-2 size-1.5 shrink-0 rounded-full bg-warning" />
                        <span>{g}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            <section className="flex flex-col md:col-span-7 lg:min-h-0">
              <div className="mb-2 flex shrink-0 items-center justify-between">
                <h3 className={sectionLabel}>About the job</h3>
                <Link
                  href={`/jobs/${currentJob.job_id}?source=${encodeURIComponent("/")}`}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                >
                  Full page
                  <ExternalLink className="size-3" />
                </Link>
              </div>
              <div className="jd-scroll custom-scrollbar max-h-72 select-text overflow-y-auto rounded-xl bg-muted/40 p-3.5 lg:max-h-none lg:min-h-0 lg:flex-1">
                {currentJob.description ? (
                  <MarkdownRenderer content={currentJob.description} compact />
                ) : (
                  <p className="text-xs text-subtle-foreground">No description provided.</p>
                )}
              </div>
            </section>
          </div>

          {/* Action bar */}
          <footer className="sticky bottom-0 z-10 shrink-0 border-t border-border/70 bg-card/95 px-3 py-2.5 backdrop-blur-md sm:px-4">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onPass(currentJob)}
                title="Not interested (←)"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border/70 bg-card text-xs font-semibold text-foreground-secondary transition-colors hover:border-danger-border hover:bg-danger-soft hover:text-danger-soft-foreground sm:text-sm cursor-pointer"
              >
                <ThumbsDown className="size-4" />
                <span>Pass</span>
                <Kbd>←</Kbd>
              </button>
              <button
                type="button"
                onClick={() => onSnooze(currentJob)}
                title="Hide for 5 days (↓)"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border/70 bg-card text-xs font-semibold text-foreground-secondary transition-colors hover:border-warning-border hover:bg-warning-soft hover:text-warning-soft-foreground sm:text-sm cursor-pointer"
              >
                <Clock className="size-4" />
                <span>Later</span>
                <Kbd>↓</Kbd>
              </button>
              <button
                type="button"
                onClick={() => onLockIn(currentJob)}
                title="Add to your apply list (→)"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-primary text-xs font-semibold text-primary-foreground shadow-sm ring-4 ring-primary/15 transition-colors hover:bg-primary/90 sm:text-sm cursor-pointer"
              >
                <Heart className="size-4" />
                <span>Lock in</span>
                <Kbd inverted>→</Kbd>
              </button>
            </div>
          </footer>
        </article>
      </div>

      {/* Today's picks */}
      <aside className={`${homeCard} flex flex-col overflow-clip lg:col-span-4 lg:h-full lg:min-h-0`}>
        <LockInProgress locked={lockedCountToday} goal={dailyApplyGoal} />

        <div className="custom-scrollbar px-4 pb-3 sm:px-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <div className="mb-2 flex items-center justify-between">
            <h3 className={sectionLabel}>Ready to apply</h3>
            <span className="text-xs font-semibold tabular-nums text-muted-foreground">{lockedJobs.length}</span>
          </div>
          {lockedJobs.length > 0 ? (
            <ul className="space-y-1">
              {lockedJobs.slice(0, 8).map((item) => (
                <li
                  key={item.job_id}
                  style={{ animation: "var(--animate-pop-in)" }}
                  className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-muted/60"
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
                  <span className="text-xs font-bold tabular-nums text-primary">
                    {item.total_score ?? item.resume_score ?? 0}%
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Jobs you lock in show up here, ready to apply.
            </p>
          )}
        </div>

        <div className="shrink-0 border-t border-border/70 p-3">
          <button
            type="button"
            onClick={onSwitchToSprint}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-inverse text-sm font-semibold text-inverse-foreground transition-colors hover:bg-inverse-hover cursor-pointer"
          >
            Start applying
            <ArrowRight className="size-4" />
          </button>
        </div>
      </aside>
    </div>
  );
}

function LockInProgress({ locked, goal }: { locked: number; goal: number }) {
  const hit = locked >= goal;
  const pct = Math.min(100, Math.round((locked / Math.max(1, goal)) * 100));
  const left = Math.max(0, goal - locked);
  return (
    <div className="shrink-0 px-4 pb-4 pt-4 sm:px-5">
      <div className="mb-2 flex items-center gap-2">
        <Target className={`size-4 ${hit ? "text-success" : "text-primary"}`} />
        <h3 className="text-sm font-bold text-foreground">Locked in today</h3>
        <span
          className={`ml-auto text-xs font-bold tabular-nums ${hit ? "text-success" : "text-foreground-secondary"}`}
        >
          {locked}/{goal}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ease-out ${hit ? "bg-success" : "bg-primary"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {hit
          ? "Today's picks are done. Keep sorting or start applying."
          : `Lock in ${left} more job${left === 1 ? "" : "s"} to fill today's goal.`}
      </p>
    </div>
  );
}

function Kbd({ children, inverted = false }: { children: React.ReactNode; inverted?: boolean }) {
  return (
    <kbd
      className={`hidden rounded-md px-1.5 py-0.5 font-sans text-[10px] font-bold sm:inline ${
        inverted ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground"
      }`}
    >
      {children}
    </kbd>
  );
}
