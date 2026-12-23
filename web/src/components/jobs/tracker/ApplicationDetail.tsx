"use client";

import { useState } from "react";
import { useCoverLetter } from "@/components/cover-letter/CoverLetterProvider";
import { copyToClipboard } from "@/lib/clipboard";
import Link from "next/link";
import {
  CalendarClock,
  CalendarPlus,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flag,
  Info,
  Mail,
  MapPin,
  RotateCcw,
  Send,
  Trash2,
  Undo2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import type { ApplicationStep, Job, StepContact } from "@/types";
import {
  ACTIVE_STATUSES,
  FEELING_META,
  formatDateTime,
  getCompanyAvatarClass,
  getCompanyInitials,
  getNextAction,
  getStatusMeta,
  isClosedStatus,
  jobPostingUrl,
  parseStatusHistory,
  parseSteps,
  type AppliedStatus,
} from "@/lib/applied-status";
import { iconPill, sectionLabel } from "@/components/shared/surfaces";
import NotesEditor from "@/components/jobs/applied/NotesEditor";
import FloatingMenu from "./FloatingMenu";
import SmartAction from "./SmartAction";
import StageMenuItems from "./StageMenuItems";
import { describeJourney, formatWhen, stepTitle } from "./journey-text";
import type { TrackerActions } from "./types";

interface TimelineItem {
  key: string;
  at: number;
  title: string;
  detail?: string | null;
  dotClass: string;
  step?: ApplicationStep;
}

const linkPill =
  "inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised";

function buildTimeline(job: Job, now: number): TimelineItem[] {
  const items: TimelineItem[] = [];
  const applied = job.application_date ? new Date(job.application_date).getTime() : null;
  if (applied) items.push({ key: "applied", at: applied, title: "Applied", dotClass: "bg-info" });

  for (const [i, entry] of parseStatusHistory(job.status_history).entries()) {
    if (entry.to === "applied") continue;
    items.push({
      key: `h${i}`,
      at: new Date(entry.at).getTime(),
      title: `Moved to ${getStatusMeta(entry.to).label}`,
      detail: entry.note,
      dotClass: getStatusMeta(entry.to).dotClass,
    });
  }

  for (const step of parseSteps(job.application_steps)) {
    const at = new Date(step.at).getTime();
    if (!step.done && at > now) continue; // shown under "Coming up"
    items.push({
      key: step.id,
      at,
      title: stepTitle(step),
      detail: stepTitle(step) === step.note ? null : step.note,
      dotClass: step.type === "follow_up" ? "bg-info" : "bg-violet",
      step,
    });
  }
  return items.sort((a, b) => b.at - a.at);
}

function collectContacts(job: Job): StepContact[] {
  const seen = new Map<string, StepContact>();
  for (const step of parseSteps(job.application_steps)) {
    const c = step.contact;
    if (!c) continue;
    const key = (c.email || c.url || c.name || "").toLowerCase();
    if (key && !seen.has(key)) seen.set(key, c);
  }
  return [...seen.values()];
}

/** Where to go back to when reopening a closed application. */
function previousActiveStatus(job: Job): AppliedStatus {
  const history = parseStatusHistory(job.status_history);
  for (let i = history.length - 1; i >= 0; i--) {
    const to = history[i].to as AppliedStatus;
    if (ACTIVE_STATUSES.includes(to)) return to;
  }
  return "applied";
}

export default function ApplicationDetail({
  job,
  now,
  actions,
}: {
  job: Job;
  now: number;
  actions: TrackerActions;
}) {
  const meta = getStatusMeta(job.status);
  const action = getNextAction(job, now);
  const closed = isClosedStatus(job.status);
  const upcoming = parseSteps(job.application_steps).filter(
    (s) => !s.done && new Date(s.at).getTime() > now
  );
  const timeline = buildTimeline(job, now);
  const contacts = collectContacts(job);
  const [showAllTimeline, setShowAllTimeline] = useState(false);
  const visibleTimeline = showAllTimeline ? timeline : timeline.slice(0, 6);

  const copy = async (value: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      toast.success("Copied");
    } else {
      toast.error("Couldn't copy. Your browser blocked the clipboard.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex items-start gap-3">
        <span
          className={`flex size-12 shrink-0 items-center justify-center rounded-full bg-linear-to-br text-sm font-bold ${getCompanyAvatarClass(
            job.company
          )}`}
        >
          {getCompanyInitials(job.company)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug tracking-tight text-foreground">{job.job_title}</h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground-secondary">{job.company}</span>
            {job.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" />
                {job.location}
              </span>
            )}
            {typeof job.resume_score === "number" && (
              <span className="font-semibold text-success">{job.resume_score}% match</span>
            )}
          </p>
        </div>
        <FloatingMenu
          triggerLabel={`Stage: ${meta.label}. Change stage`}
          title="Change stage"
          triggerClassName={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold cursor-pointer ${meta.pillClass}`}
          trigger={
            <>
              <span className={`size-2 rounded-full ${meta.dotClass}`} />
              {meta.label}
              <ChevronDown className="size-3 opacity-70" />
            </>
          }
          height={300}
        >
          {(close) => <StageMenuItems job={job} actions={actions} close={close} showQuickActions={false} />}
        </FloatingMenu>
      </header>

      {/* Where it stands + next action */}
      {closed ? (
        <section className="rounded-2xl border border-border/70 bg-muted/40 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Flag className="size-4 text-muted-foreground" />
            {describeJourney(job, now)}
          </p>
          {(job.application_outcome?.reasons?.length ?? 0) > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {job.application_outcome!.reasons!.map((r) => (
                <span key={r} className="rounded-full border border-border/70 bg-card px-2.5 py-0.5 text-xs text-foreground-secondary">
                  {r}
                </span>
              ))}
            </div>
          )}
          {job.application_outcome?.note && (
            <p className="mt-2 text-sm text-foreground-secondary">{job.application_outcome.note}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => actions.openOutcome(job)} className={`${linkPill} cursor-pointer`}>
              <Flag className="size-3.5" />
              {job.application_outcome?.reasons?.length || job.application_outcome?.note ? "Edit reason" : "Add reason"}
            </button>
            <button
              type="button"
              onClick={() => void actions.moveTo(job, previousActiveStatus(job))}
              className={`${linkPill} cursor-pointer`}
            >
              <RotateCcw className="size-3.5" />
              Reopen
            </button>
          </div>
        </section>
      ) : (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-muted/40 p-4">
          <p className="min-w-0 text-sm font-semibold text-foreground">{describeJourney(job, now)}</p>
          <div className="flex flex-wrap gap-2">
            <SmartAction job={job} action={action} actions={actions} size="panel" />
            {action.kind !== "upcoming" && action.kind !== "waiting" && (
              <button type="button" onClick={() => actions.openAddStep(job)} className={`${linkPill} h-9 cursor-pointer`}>
                <CalendarPlus className="size-3.5 text-primary" />
                Add step
              </button>
            )}
            {action.kind !== "follow_up" && (
              <button type="button" onClick={() => void actions.followedUp(job)} className={`${linkPill} h-9 cursor-pointer`}>
                <Send className="size-3.5 text-info" />I followed up
              </button>
            )}
          </div>
        </section>
      )}

      {/* Coming up */}
      {upcoming.length > 0 && (
        <section>
          <h3 className={`${sectionLabel} mb-2`}>Coming up</h3>
          <ul className="space-y-2">
            {upcoming.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-xl border border-violet-border bg-violet-soft/50 px-3 py-2.5">
                <CalendarClock className="size-4 shrink-0 text-violet" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">{stepTitle(s)}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatWhen(s.at, now)}
                    {s.note && stepTitle(s) !== s.note ? ` · ${s.note}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void actions.deleteStep(job, s.id)}
                  className={`${iconPill} size-8`}
                  aria-label="Remove this step"
                  title="Remove"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Journey */}
      <section>
        <h3 className={`${sectionLabel} mb-3`}>Journey</h3>
        {timeline.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing logged yet.</p>
        ) : (
          <ol className="relative space-y-4 pl-5">
            <span aria-hidden className="absolute bottom-1 left-[5px] top-1 w-px bg-border" />
            {visibleTimeline.map((item) => (
              <li key={item.key} className="group/item relative">
                <span className={`absolute -left-5 top-1.5 size-2.5 rounded-full ring-4 ring-card ${item.dotClass}`} />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">
                      {item.title}
                      {item.step?.feeling && (
                        <span className="ml-1.5 text-xs font-medium text-muted-foreground">
                          {FEELING_META[item.step.feeling].emoji} {FEELING_META[item.step.feeling].label}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-subtle-foreground">{formatDateTime(new Date(item.at).toISOString())}</p>
                    {item.detail && <p className="mt-1 text-sm text-foreground-secondary">{item.detail}</p>}
                    {item.step?.contact && (
                      <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <UserRound className="size-3" />
                        {item.step.contact.name || item.step.contact.email || "Contact"}
                      </p>
                    )}
                  </div>
                  {item.step && (
                    <button
                      type="button"
                      onClick={() => void actions.deleteStep(job, item.step!.id)}
                      className="rounded-full p-1.5 text-subtle-foreground opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger group-hover/item:opacity-100 focus-visible:opacity-100 cursor-pointer"
                      aria-label={`Remove ${item.title}`}
                      title="Remove"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
        {timeline.length > 6 && (
          <button
            type="button"
            onClick={() => setShowAllTimeline((v) => !v)}
            className="mt-3 text-xs font-semibold text-primary hover:underline cursor-pointer"
          >
            {showAllTimeline ? "Show less" : `Show all ${timeline.length}`}
          </button>
        )}
      </section>

      {/* People */}
      {contacts.length > 0 && (
        <section>
          <h3 className={`${sectionLabel} mb-2`}>People</h3>
          <ul className="overflow-hidden rounded-xl border border-border/70">
            {contacts.map((c, i) => (
              <li key={i} className="flex items-center gap-3 border-b border-border/60 px-3 py-2.5 last:border-b-0">
                <UserRound className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{c.name || c.email || "Contact"}</p>
                  {c.email && c.name && <p className="truncate text-xs text-muted-foreground">{c.email}</p>}
                </div>
                {c.email && (
                  <button type="button" onClick={() => void copy(c.email!)} className={`${iconPill} size-8`} aria-label="Copy email" title="Copy email">
                    <Copy className="size-3.5" />
                  </button>
                )}
                {c.url && (
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className={`${iconPill} size-8`} aria-label="Open profile" title="Open profile">
                    <ExternalLink className="size-3.5" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Notes */}
      <section>
        <h3 className={`${sectionLabel} mb-2`}>Notes</h3>
        <NotesEditor jobId={job.job_id} initialNotes={job.notes || ""} onSave={actions.saveNotes} />
      </section>

      {/* Links */}
      <section className="flex flex-wrap gap-2">
        <Link href={`/jobs/${job.job_id}?source=/jobs/applied`} className={linkPill}>
          <Info className="size-3.5" />
          Job details
        </Link>
        <a href={job.application_url?.startsWith("http") ? job.application_url : jobPostingUrl(job)} target="_blank" rel="noopener noreferrer" className={linkPill}>
          <ExternalLink className="size-3.5" />
          Original posting
        </a>
        {job.customized_resume_id && (
          <>
            <Link href={`/jobs/${job.job_id}/resumes/${job.customized_resume_id}?source=/jobs/applied`} className={linkPill}>
              <FileText className="size-3.5 text-success" />
              Resume
            </Link>
            <a
              href={`/api/customized_resumes/${encodeURIComponent(job.customized_resume_id)}/pdf?download=true`}
              download
              className={linkPill}
              title="Download the tailored resume as a PDF"
            >
              <Download className="size-3.5" aria-hidden />
              Download resume
            </a>
          </>
        )}
        <CoverLetterButton job={job} className={linkPill} />
      </section>

      <div className="border-t border-border/60 pt-4">
        <button
          type="button"
          onClick={() => void actions.undoApplication(job)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-danger cursor-pointer"
          title="Takes this job off your applied list and puts it back where it was"
        >
          <Undo2 className="size-3.5" />
          I didn&apos;t actually apply
        </button>
      </div>
    </div>
  );
}

function CoverLetterButton({ job, className }: { job: Job; className: string }) {
  const { openCoverLetter } = useCoverLetter();
  return (
    <button type="button" onClick={() => openCoverLetter(job)} className={`${className} cursor-pointer`}>
      <Mail className="size-3.5 text-purple" />
      Cover letter
    </button>
  );
}
