"use client";

import { toast } from "sonner";
import { copyToClipboard } from "@/lib/clipboard";
import {
  ArrowRight,
  Briefcase,
  Check,
  Copy,
  FolderOpen,
  LayoutList,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { CustomSection, Experience, Job, Project, Resume } from "@/types";
import { jobKeywords, keywordCoverage, leftOutFromMaster } from "@/lib/tailoring-fit";

const panel = "rounded-2xl border border-border/70 bg-card p-4 shadow-xs";
const pill =
  "inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-primary-border hover:bg-primary-soft/40 hover:text-primary-soft-foreground disabled:opacity-50 cursor-pointer";

function scoreTone(score: number) {
  if (score >= 80) return { text: "text-success", bar: "bg-success", label: "Strong match" };
  if (score >= 60) return { text: "text-primary", bar: "bg-primary", label: "Good match" };
  if (score >= 40) return { text: "text-warning", bar: "bg-warning", label: "Fair match" };
  return { text: "text-danger", bar: "bg-danger", label: "Weak match" };
}

interface JobFitPanelProps {
  job: Job | null;
  draft: Resume;
  masterResume: Resume | null;
  score: number | null;
  startScore: number | null;
  isRescoring: boolean;
  onRescore: () => void;
  onAddExperience: (exp: Experience) => void;
  onAddProject: (proj: Project) => void;
  onAddCustomSection: (section: CustomSection) => void;
}

export default function JobFitPanel({
  job,
  draft,
  masterResume,
  score,
  startScore,
  isRescoring,
  onRescore,
  onAddExperience,
  onAddProject,
  onAddCustomSection,
}: JobFitPanelProps) {
  const keywords = jobKeywords(job, draft);
  const { included, missing } = keywordCoverage(draft, keywords);
  const coverage = keywords.length ? Math.round((included.length / keywords.length) * 100) : 0;
  const leftOut = leftOutFromMaster(draft, masterResume);
  const leftOutCount = leftOut.experience.length + leftOut.projects.length + leftOut.custom.length;
  const plan = draft.curation_plan;
  const delta = score !== null && startScore !== null ? score - startScore : 0;
  const tone = scoreTone(score ?? 0);

  const copy = async (kw: string) => {
    const ok = await copyToClipboard(kw);
    if (ok) {
      toast.success(`Copied "${kw}"`, { description: "Paste it where it fits truthfully." });
    } else {
      toast.error("Couldn't copy to the clipboard");
    }
  };

  return (
    <div className="space-y-3">
      {/* Match score */}
      <section className={panel}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-muted-foreground">Match score</p>
            {score !== null ? (
              <p className="mt-1 flex items-baseline gap-2">
                <span className={`text-4xl font-extrabold leading-none tabular-nums ${tone.text}`}>
                  {score}%
                </span>
                <span className="text-xs font-semibold text-foreground-secondary">{tone.label}</span>
                {delta !== 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      delta > 0 ? "bg-success-soft text-success-soft-foreground" : "bg-danger-soft text-danger"
                    }`}
                    title={`Started at ${startScore}%`}
                  >
                    {delta > 0 ? "+" : ""}
                    {delta}
                  </span>
                )}
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Not scored yet</p>
            )}
          </div>
          <button type="button" onClick={onRescore} disabled={isRescoring} className={pill}>
            {isRescoring ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            {isRescoring ? "Checking…" : "Check my edits"}
          </button>
        </div>
        {score !== null && (
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-raised">
            <div
              className={`h-full rounded-full transition-all duration-700 ${tone.bar}`}
              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
            />
          </div>
        )}
        <p className="mt-2 text-[11px] text-muted-foreground">
          How well this resume, including unsaved edits, matches{" "}
          {job ? `${job.job_title} at ${job.company}` : "the job description"}.
        </p>
      </section>

      {/* Keywords */}
      {keywords.length > 0 && (
        <section className={panel}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">Keywords from the job</h3>
            <span className="text-xs font-semibold tabular-nums text-foreground-secondary">
              {included.length} of {keywords.length}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-raised">
            <div className="h-full rounded-full bg-success transition-all duration-500" style={{ width: `${coverage}%` }} />
          </div>

          {missing.length > 0 && (
            <div className="mt-3">
              <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground">
                Not in your resume yet · tap to copy
              </p>
              <div className="flex flex-wrap gap-1.5">
                {missing.map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => copy(kw)}
                    className="group inline-flex items-center gap-1 rounded-full border border-dashed border-border-strong bg-card px-2 py-0.5 text-[11px] font-medium text-foreground-secondary transition-colors hover:border-primary-border hover:text-primary-soft-foreground cursor-pointer"
                  >
                    {kw}
                    <Copy className="size-3 opacity-40 group-hover:opacity-100" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {included.length > 0 && (
            <div className="mt-3">
              <p className="mb-1.5 text-[11px] font-semibold text-muted-foreground">Already included</p>
              <div className="flex flex-wrap gap-1.5">
                {included.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success-soft-foreground"
                  >
                    <Check className="size-3" />
                    {kw}
                  </span>
                ))}
              </div>
            </div>
          )}
          <p className="mt-3 text-[11px] text-muted-foreground">
            Only add skills you really have. Recruiters will ask about them.
          </p>
        </section>
      )}

      {/* AI's approach */}
      {plan && (plan.verified_primary_identity || plan.strategy_summary) && (
        <section className={`${panel} space-y-2 text-xs`}>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Sparkles className="size-3.5 text-primary" />
            How the AI tailored it
          </h3>
          {plan.verified_primary_identity && (
            <p className="leading-relaxed text-muted-foreground">
              <span className="font-semibold text-foreground-secondary">Pitched you as: </span>
              {plan.verified_primary_identity}
            </p>
          )}
          {plan.strategy_summary && (
            <p className="leading-relaxed text-muted-foreground">
              <span className="font-semibold text-foreground-secondary">Approach: </span>
              {plan.strategy_summary}
            </p>
          )}
          {plan.missing_skills_acknowledged?.length > 0 && (
            <p className="leading-relaxed text-muted-foreground">
              <span className="font-semibold text-foreground-secondary">Left out on purpose: </span>
              {plan.missing_skills_acknowledged.join(", ")}
              <span className="text-subtle-foreground"> (not on your main resume)</span>
            </p>
          )}
        </section>
      )}

      {/* Add back from the main resume */}
      {masterResume && (
        <section className={panel}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">Add from your main resume</h3>
            {leftOutCount > 0 && (
              <span className="text-xs font-semibold tabular-nums text-muted-foreground">{leftOutCount} left out</span>
            )}
          </div>
          {leftOutCount === 0 ? (
            <p className="mt-1.5 text-xs text-muted-foreground">
              Everything from your main resume is already in this one.
            </p>
          ) : (
            <>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                The AI left these out for this job. Add any back if they help.
              </p>
              <ul className="mt-2.5 space-y-1.5">
                {leftOut.experience.map((exp, i) => (
                  <LeftOutRow
                    key={`e-${i}`}
                    icon={<Briefcase className="size-3.5" />}
                    title={exp.job_title}
                    subtitle={exp.company}
                    onAdd={() => onAddExperience(exp)}
                  />
                ))}
                {leftOut.projects.map((proj, i) => (
                  <LeftOutRow
                    key={`p-${i}`}
                    icon={<FolderOpen className="size-3.5" />}
                    title={proj.name}
                    subtitle={proj.role || "Project"}
                    onAdd={() => onAddProject(proj)}
                  />
                ))}
                {leftOut.custom.map((cs) => (
                  <LeftOutRow
                    key={`c-${cs.id}`}
                    icon={<LayoutList className="size-3.5" />}
                    title={cs.title}
                    subtitle="Section"
                    onAdd={() => onAddCustomSection(cs)}
                  />
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {job && (
        <a
          href={`/jobs/${job.job_id}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-between rounded-2xl border border-dashed border-border px-4 py-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
        >
          Read the full job description (new tab)
          <ArrowRight className="size-3.5" />
        </a>
      )}
    </div>
  );
}

function LeftOutRow({
  icon,
  title,
  subtitle,
  onAdd,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onAdd: () => void;
}) {
  return (
    <li className="flex items-center gap-2.5 rounded-xl border border-border/60 px-2.5 py-2">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-raised text-muted-foreground">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-foreground">{title}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{subtitle}</span>
      </span>
      <button type="button" onClick={onAdd} className={pill}>
        <Plus className="size-3" /> Add
      </button>
    </li>
  );
}
