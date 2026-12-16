import type { ApplicationStep, Job } from "@/types";
import {
  APPLIED_STATUS_META,
  STEP_TYPE_META,
  getLastActivity,
  getLastDoneStep,
  getNextAction,
  getReachedStep,
  getStatusMeta,
  isClosedStatus,
  type NextAction,
} from "@/lib/applied-status";

const DAY_MS = 86_400_000;

/** "Today 3:00 PM", "Tomorrow 10:00 AM", "Fri 3:00 PM", "Dec 3" */
export function formatWhen(iso: string, now: number = Date.now()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const startOf = (t: number) => {
    const x = new Date(t);
    return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  };
  const dayDiff = Math.round((startOf(d.getTime()) - startOf(now)) / DAY_MS);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (dayDiff === 0) return `Today ${time}`;
  if (dayDiff === 1) return `Tomorrow ${time}`;
  if (dayDiff === -1) return `Yesterday`;
  if (dayDiff > 1 && dayDiff < 7) return `${d.toLocaleDateString("en-US", { weekday: "short" })} ${time}`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Display name for a step: "Other" steps use their note when it's short (e.g. "Call"). */
export function stepTitle(step: Pick<ApplicationStep, "type" | "note">, short = false): string {
  if (step.type === "other" && step.note && step.note.length <= 40) return step.note;
  return short ? STEP_TYPE_META[step.type].short : STEP_TYPE_META[step.type].label;
}

export function daysLabel(days: number): string {
  if (days <= 0) return "today";
  return `${days} day${days === 1 ? "" : "s"}`;
}

/** One short line describing where an application stands. */
export function describeJourney(job: Job, now: number = Date.now()): string {
  const action: NextAction = getNextAction(job, now);
  const meta = getStatusMeta(job.status);

  if (isClosedStatus(job.status)) {
    const reached = job.application_outcome?.reached_step ?? getReachedStep(job);
    return reached && reached !== "follow_up"
      ? `${meta.label} after ${STEP_TYPE_META[reached].label.toLowerCase()}`
      : meta.label;
  }

  const lastStep = getLastDoneStep(job);
  const where = lastStep ? `${stepTitle(lastStep, true)} done` : meta.label;

  switch (action.kind) {
    case "review":
      return `${stepTitle(action.step, true)} · how did it go?`;
    case "upcoming":
      return `${stepTitle(action.step, true)} · ${formatWhen(action.step.at, now)}`;
    case "follow_up":
    case "suggest_no_response":
    case "waiting": {
      const last = getLastActivity(job, now);
      const followedUp = last?.kind === "follow_up";
      return `${followedUp ? "Followed up" : where} · waiting ${daysLabel(action.waitingDays)}`;
    }
    default:
      return where;
  }
}

/** Label for the row's single smart action button, or null when there is none. */
export function nextActionLabel(action: NextAction): string | null {
  switch (action.kind) {
    case "review":
      return "How did it go?";
    case "follow_up":
      return "I followed up";
    case "suggest_no_response":
      return "No response?";
    case "upcoming":
    case "waiting":
      return "Add step";
    default:
      return null;
  }
}

export const STAGE_LABEL = (status: string) =>
  APPLIED_STATUS_META[status as keyof typeof APPLIED_STATUS_META]?.label ?? status;
