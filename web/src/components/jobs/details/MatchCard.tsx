"use client";

import { useState } from "react";
import { AlertTriangle, Check, Lightbulb, Loader2, RefreshCw, Star } from "lucide-react";
import LikeNotes from "@/components/jobs/LikeNotes";
import LimitNotes from "@/components/jobs/LimitNotes";
import { CAN_GET_IT, WHAT_YOU_WANT } from "@/lib/plan/labels";
import ExplanationNote from "@/components/jobs/ExplanationNote";
import { needsExplanation, reasonsAgainst, reasonsFor } from "@/lib/scoring/explained";
import type { Job } from "@/types";
import type { Explanation } from "./useExplanation";

const PREVIEW_SKILLS = 8;

function tone(score: number) {
  if (score >= 80) return { text: "text-success", ring: "stroke-success", label: "Strong match" };
  if (score >= 60) return { text: "text-primary", ring: "stroke-primary", label: "Good match" };
  if (score >= 40) return { text: "text-warning", ring: "stroke-warning", label: "Fair match" };
  return { text: "text-danger", ring: "stroke-danger", label: "Weak match" };
}

interface MatchCardProps {
  job: Job;
  explanation: Explanation;
  isRescoring: boolean;
  onRescore: () => void;
  onOpenCompany: () => void;
}

/** Match score, skills you have vs. gaps, things to know and the AI's tip. */
export default function MatchCard({ job, explanation, isRescoring, onRescore, onOpenCompany }: MatchCardProps) {
  const score = job.total_score ?? job.resume_score;
  const breakdown = job.score_breakdown;
  const matched = breakdown?.matched_skills ?? [];
  const gaps = breakdown?.skill_gaps ?? [];
  const flags = breakdown?.red_flags ?? [];
  const [showAll, setShowAll] = useState(false);

  if (score === null || score === undefined) {
    return (
      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
        <h2 className="text-sm font-semibold text-foreground">Match</h2>
        <p className="mt-1 text-xs text-muted-foreground">This job hasn&apos;t been scored yet.</p>
        <button
          type="button"
          onClick={onRescore}
          disabled={isRescoring}
          className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
        >
          {isRescoring ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          Score it now
        </button>
      </section>
    );
  }

  const t = tone(score);
  const r = 26;
  const circumference = 2 * Math.PI * r;

  return (
    <section className="min-w-0 rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
      <div className="flex items-center gap-4">
        <div className="relative size-16 shrink-0">
          <svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden>
            <circle cx="32" cy="32" r={r} className="fill-none stroke-surface-raised" strokeWidth="6" />
            <circle
              cx="32"
              cy="32"
              r={r}
              className={`fill-none ${t.ring} transition-all duration-700`}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - Math.min(100, Math.max(0, score)) / 100)}
            />
          </svg>
          <span className={`absolute inset-0 flex items-center justify-center text-base font-extrabold tabular-nums ${t.text}`}>
            {score}%
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-foreground">{t.label}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
            {job.resume_score != null && <span>{CAN_GET_IT} {job.resume_score}%</span>}
            {job.rescued_by && (
              <span title="Our filters skipped this job, and a check found it was a good match">
                {job.rescued_by === "manual_check" ? "Rescued by your check" : "Rescued by spot check"}
              </span>
            )}
            {job.dream_score != null && (
              <button type="button" onClick={onOpenCompany} className="inline-flex items-center gap-0.5 font-semibold text-streak hover:underline cursor-pointer">
                <Star className="size-3 fill-current" /> {WHAT_YOU_WANT} {job.dream_score}%
              </button>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onRescore}
          disabled={isRescoring}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground disabled:opacity-50 cursor-pointer"
          title="Score again with your current resume and plan"
          aria-label="Score again"
        >
          <RefreshCw className={`size-3.5 ${isRescoring ? "animate-spin" : ""}`} />
        </button>
      </div>

      <ExplanationNote explanation={explanation} className="mt-3" />

      {(breakdown?.direction_name || breakdown?.want_summary) && (
        <p className="mt-3 text-[11px] leading-relaxed text-foreground-secondary">
          {breakdown.direction_name && (
            <span className="font-semibold text-foreground">
              {breakdown.direction_name}
              {breakdown.direction_priority === "fine" && " (fine for now)"}
              {breakdown.want_summary && ". "}
            </span>
          )}
          {breakdown.want_summary}
        </p>
      )}

      {needsExplanation(job) && (
        <ul className="mt-3 space-y-1 text-[11px] leading-relaxed text-foreground-secondary">
          {reasonsFor(job).map((point) => (
            <li key={point} className="flex gap-1.5">
              <Check className="mt-0.5 size-3 shrink-0 text-success" aria-hidden /> {point}
            </li>
          ))}
          {reasonsAgainst(job).map((point) => (
            <li key={point} className="flex gap-1.5">
              <AlertTriangle className="mt-0.5 size-3 shrink-0 text-warning" aria-hidden /> {point}
            </li>
          ))}
        </ul>
      )}
      <LimitNotes job={job} className="mt-3" />
      <LikeNotes job={job} className="mt-3" />

      {matched.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground">
            You have · {matched.length}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(showAll ? matched : matched.slice(0, PREVIEW_SKILLS)).map((s) => (
              <span key={s} className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success-soft-foreground">
                <Check className="size-3" /> {s}
              </span>
            ))}
            {!showAll && matched.length > PREVIEW_SKILLS && (
              <button type="button" onClick={() => setShowAll(true)} className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-primary hover:underline cursor-pointer">
                +{matched.length - PREVIEW_SKILLS} more
              </button>
            )}
          </div>
        </div>
      )}

      {gaps.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground">Missing · {gaps.length}</p>
          <div className="flex flex-wrap gap-1.5">
            {gaps.map((s) => (
              <span key={s} className="rounded-full border border-dashed border-border-strong px-2 py-0.5 text-[11px] font-medium text-foreground-secondary">
                {s}
              </span>
            ))}
          </div>
        </div>
      )}

      {flags.length > 0 && (
        <div className="mt-3 rounded-xl bg-warning-soft/60 p-3">
          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-warning-soft-foreground">
            <AlertTriangle className="size-3.5 text-warning" /> Good to know
          </p>
          <ul className="space-y-1 text-[11px] leading-relaxed text-foreground-secondary">
            {flags.map((f) => (
              <li key={f} className="flex gap-1.5">
                <span className="mt-1.5 size-1 shrink-0 rounded-full bg-warning" />
                {f}
              </li>
            ))}
          </ul>
        </div>
      )}

      {breakdown?.actionable_advice && (
        <div className="mt-3 rounded-xl bg-primary-soft/50 p-3">
          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-primary-soft-foreground">
            <Lightbulb className="size-3.5 text-primary" /> Tip for this application
          </p>
          <p className="text-[11px] leading-relaxed text-foreground-secondary">{breakdown.actionable_advice}</p>
        </div>
      )}
    </section>
  );
}
