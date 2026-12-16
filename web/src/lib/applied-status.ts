import {
  ApplicationStep,
  ApplicationStepType,
  Job,
  StatusHistoryEntry,
  StepFeeling,
} from "@/types";

/** Application stages stored in jobs.status once a job has been applied to. */
export type AppliedStatus =
  | "applied"
  | "interviewing"
  | "offer"
  | "accepted"
  | "rejected"
  | "withdrawn"
  | "no_response";

/** Stages that are still in progress. */
export const ACTIVE_STATUSES: AppliedStatus[] = ["applied", "interviewing", "offer"];
/** Stages where the application has ended. */
export const CLOSED_STATUSES: AppliedStatus[] = ["accepted", "rejected", "withdrawn", "no_response"];
export const APPLIED_STATUSES: AppliedStatus[] = [...ACTIVE_STATUSES, ...CLOSED_STATUSES];

export interface AppliedStatusMeta {
  label: string;
  dotClass: string;
  pillClass: string;
  pillActiveClass: string;
  barClass: string;
  description: string;
  closed: boolean;
}

export const APPLIED_STATUS_META: Record<AppliedStatus, AppliedStatusMeta> = {
  applied: {
    label: "Applied",
    dotClass: "bg-info",
    pillClass: "bg-info-soft text-info-soft-foreground border-info-border",
    pillActiveClass: "bg-info text-info-foreground border-info",
    barClass: "bg-info",
    description: "Sent, waiting to hear back",
    closed: false,
  },
  interviewing: {
    label: "Interviewing",
    dotClass: "bg-violet",
    pillClass: "bg-violet-soft text-violet-soft-foreground border-violet-border",
    pillActiveClass: "bg-violet text-violet-foreground border-violet",
    barClass: "bg-violet",
    description: "Talking with the company",
    closed: false,
  },
  offer: {
    label: "Offer",
    dotClass: "bg-success",
    pillClass: "bg-success-soft text-success-soft-foreground border-success-border",
    pillActiveClass: "bg-success text-success-foreground border-success",
    barClass: "bg-success",
    description: "You have an offer",
    closed: false,
  },
  accepted: {
    label: "Accepted",
    dotClass: "bg-teal",
    pillClass: "bg-teal-soft text-teal-soft-foreground border-teal-border",
    pillActiveClass: "bg-teal text-teal-foreground border-teal",
    barClass: "bg-teal",
    description: "You took the job",
    closed: true,
  },
  rejected: {
    label: "Rejected",
    dotClass: "bg-danger",
    pillClass: "bg-danger-soft text-danger border-danger-border",
    pillActiveClass: "bg-danger text-danger-foreground border-danger",
    barClass: "bg-danger",
    description: "The company said no",
    closed: true,
  },
  withdrawn: {
    label: "Withdrawn",
    dotClass: "bg-subtle-foreground",
    pillClass: "bg-muted text-muted-foreground border-border",
    pillActiveClass: "bg-inverse text-inverse-foreground border-inverse",
    barClass: "bg-subtle-foreground",
    description: "You pulled out",
    closed: true,
  },
  no_response: {
    label: "No response",
    dotClass: "bg-orange",
    pillClass: "bg-orange-soft text-orange-soft-foreground border-orange-border",
    pillActiveClass: "bg-orange text-orange-foreground border-orange",
    barClass: "bg-orange",
    description: "They never replied",
    closed: true,
  },
};

/** Optional reason chips offered when closing an application. */
export const CLOSE_REASONS: Partial<Record<AppliedStatus, string[]>> = {
  rejected: ["No reason given", "Not enough experience", "Role filled", "Salary", "Location or visa", "Other"],
  withdrawn: ["Took another offer", "Salary", "Not a good fit", "Process too long", "Other"],
  accepted: [],
  no_response: [],
};

export interface StepTypeMeta {
  label: string;
  /** Short form for list rows ("Tech round"). */
  short: string;
  /** Interview-type steps move an "Applied" job to "Interviewing". */
  interview: boolean;
  /** Ordering used to work out the furthest step reached. */
  rank: number;
}

export const STEP_TYPE_META: Record<ApplicationStepType, StepTypeMeta> = {
  recruiter_call: { label: "Recruiter call", short: "Recruiter call", interview: true, rank: 1 },
  hiring_manager: { label: "Hiring manager", short: "Manager call", interview: true, rank: 2 },
  technical: { label: "Technical round", short: "Tech round", interview: true, rank: 3 },
  take_home: { label: "Take-home task", short: "Take-home", interview: true, rank: 3 },
  panel: { label: "Panel or onsite", short: "Panel", interview: true, rank: 4 },
  final_round: { label: "Final round", short: "Final round", interview: true, rank: 5 },
  reference_check: { label: "Reference check", short: "References", interview: true, rank: 6 },
  offer_call: { label: "Offer call", short: "Offer call", interview: false, rank: 7 },
  follow_up: { label: "Followed up", short: "Followed up", interview: false, rank: 0 },
  other: { label: "Other", short: "Step", interview: true, rank: 0 },
};

/** Step types offered in the "Add step" picker (follow-ups are logged with their own button). */
export const PICKABLE_STEP_TYPES: ApplicationStepType[] = [
  "recruiter_call",
  "hiring_manager",
  "technical",
  "take_home",
  "panel",
  "final_round",
  "reference_check",
  "offer_call",
  "other",
];

export const FEELING_META: Record<StepFeeling, { label: string; emoji: string }> = {
  good: { label: "Went well", emoji: "🙂" },
  unsure: { label: "Not sure", emoji: "😐" },
  bad: { label: "Not great", emoji: "🙁" },
};

export function isAppliedStatus(value: unknown): value is AppliedStatus {
  return typeof value === "string" && APPLIED_STATUSES.includes(value as AppliedStatus);
}

export function getStatusMeta(status: string | null | undefined) {
  if (isAppliedStatus(status)) return APPLIED_STATUS_META[status];
  return APPLIED_STATUS_META.applied;
}

/** Deterministic pastel avatar gradient from a company name */
export function getCompanyAvatarClass(company: string | null | undefined): string {
  const gradients = [
    // Gradient + matching on-fill text color (white in light mode, near-black in dark).
    "from-primary to-violet text-primary-foreground",
    "from-info to-teal text-info-foreground",
    "from-success to-teal text-success-foreground",
    "from-warning to-orange text-warning-foreground",
    "from-danger to-purple text-danger-foreground",
    "from-blue to-primary text-blue-foreground",
    "from-purple to-violet text-purple-foreground",
    "from-teal to-success text-teal-foreground",
  ];
  const name = (company || "?").trim();
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return gradients[hash % gradients.length];
}

export function getCompanyInitials(company: string | null | undefined): string {
  const words = (company || "?").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Days since the application was submitted (0 for today, null when unknown) */
export function daysSinceApplication(job: Job): number | null {
  if (!job.application_date) return null;
  const applied = new Date(job.application_date);
  if (isNaN(applied.getTime())) return null;
  const now = new Date();
  return Math.max(0, Math.floor((now.getTime() - applied.getTime()) / 86_400_000));
}

export type FollowUpState = "overdue" | "due" | "upcoming" | null;

/** Whether a follow-up reminder is due/overdue for this job */
export function getFollowUpState(job: Job): FollowUpState {
  if (!job.follow_up_at) return null;
  const due = new Date(job.follow_up_at);
  if (isNaN(due.getTime())) return null;
  const now = new Date();
  const diffDays = (due.getTime() - now.getTime()) / 86_400_000;
  if (diffDays < 0) return "overdue";
  if (diffDays <= 1) return "due";
  return "upcoming";
}

/**
 * Whether the user should consider following up: a follow-up reminder is
 * due/overdue, or the application has been sitting in "applied" with no
 * movement beyond the given threshold.
 */
export function needsFollowUp(job: Job, thresholdDays: number): boolean {
  const state = getFollowUpState(job);
  if (state === "overdue" || state === "due") return true;
  if (job.status === "applied") {
    const days = daysSinceApplication(job);
    if (days !== null && days >= thresholdDays) return true;
  }
  return false;
}

export type EventUrgency = "past" | "today" | "soon" | "later";

/** Urgency of the next scheduled event (interview etc.) */
export function getEventUrgency(nextEventAt: string | null | undefined): EventUrgency | null {
  if (!nextEventAt) return null;
  const event = new Date(nextEventAt);
  if (isNaN(event.getTime())) return null;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfEventDay = new Date(event.getFullYear(), event.getMonth(), event.getDate());
  const dayDiff = Math.round((startOfEventDay.getTime() - startOfToday.getTime()) / 86_400_000);
  if (dayDiff < 0) return "past";
  if (dayDiff === 0) return "today";
  if (dayDiff <= 3) return "soon";
  return "later";
}

/** "Applied 5d ago" / "Applied today" style label */
export function formatAppliedAgo(job: Job): string {
  const days = daysSinceApplication(job);
  if (days === null) return "Applied date unknown";
  if (days === 0) return "Applied today";
  if (days === 1) return "Applied yesterday";
  return `Applied ${days}d ago`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDateTimeForInput(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Safely parse the status_history JSONB column */
export function parseStatusHistory(raw: unknown): StatusHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is StatusHistoryEntry =>
      entry !== null &&
      typeof entry === "object" &&
      typeof (entry as StatusHistoryEntry).to === "string" &&
      typeof (entry as StatusHistoryEntry).at === "string"
  );
}

export function jobPostingUrl(job: Pick<Job, "job_id" | "provider">): string {
  return job.provider === "careers_future"
    ? `https://www.mycareersfuture.gov.sg/job/${job.job_id}`
    : `https://www.linkedin.com/jobs/view/${job.job_id}`;
}

// ---------------------------------------------------------------------------
// Application journey: steps, waiting time and the single "next action"
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;

/** Nudge to follow up after this many quiet days while "Applied". */
export const FOLLOW_UP_AFTER_APPLIED_DAYS = 7;
/** Nudge to follow up this many quiet days after an interview step. */
export const FOLLOW_UP_AFTER_STEP_DAYS = 5;
/** Suggest "No response" after this many quiet days. */
export const SUGGEST_NO_RESPONSE_DAYS = 30;

const STEP_TYPES = Object.keys(STEP_TYPE_META) as ApplicationStepType[];

function toMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function isClosedStatus(status: string | null | undefined): boolean {
  return CLOSED_STATUSES.includes(status as AppliedStatus);
}

export function isActiveStatus(status: string | null | undefined): boolean {
  return ACTIVE_STATUSES.includes(status as AppliedStatus);
}

/** Safely parse the application_steps JSONB column, sorted oldest → newest. */
export function parseSteps(raw: unknown): ApplicationStep[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (s): s is ApplicationStep =>
        s !== null &&
        typeof s === "object" &&
        typeof (s as ApplicationStep).id === "string" &&
        STEP_TYPES.includes((s as ApplicationStep).type) &&
        toMs((s as ApplicationStep).at) !== null
    )
    .map((s) => ({ ...s, done: Boolean(s.done) }))
    .sort((a, b) => (toMs(a.at) ?? 0) - (toMs(b.at) ?? 0));
}

/** Earliest planned step still in the future. */
export function getUpcomingStep(job: Job, now: number = Date.now()): ApplicationStep | null {
  return (
    parseSteps(job.application_steps).find((s) => !s.done && (toMs(s.at) ?? 0) > now) ?? null
  );
}

/** Planned steps whose time has passed but the user hasn't said how they went. */
export function getStepsToReview(job: Job, now: number = Date.now()): ApplicationStep[] {
  return parseSteps(job.application_steps).filter(
    (s) => !s.done && s.type !== "follow_up" && (toMs(s.at) ?? 0) <= now
  );
}

/** Latest thing that happened: applying, a stage change, or a past step. */
export function getLastActivity(
  job: Job,
  now: number = Date.now()
): { at: number; kind: "applied" | "status" | "step" | "follow_up" } | null {
  let best: { at: number; kind: "applied" | "status" | "step" | "follow_up" } | null = null;
  const consider = (at: number | null, kind: "applied" | "status" | "step" | "follow_up") => {
    if (at === null || at > now) return;
    if (!best || at >= best.at) best = { at, kind };
  };
  consider(toMs(job.application_date), "applied");
  for (const entry of parseStatusHistory(job.status_history)) consider(toMs(entry.at), "status");
  for (const step of parseSteps(job.application_steps)) {
    consider(toMs(step.at), step.type === "follow_up" ? "follow_up" : "step");
  }
  return best;
}

/** Whole days since the last activity (null when unknown). */
export function getWaitingDays(job: Job, now: number = Date.now()): number | null {
  const last = getLastActivity(job, now);
  if (!last) return null;
  return Math.max(0, Math.floor((now - last.at) / DAY_MS));
}

/** Furthest real step reached (ignores follow-ups), for "Rejected after Technical round". */
export function getReachedStep(job: Job): ApplicationStepType | null {
  let best: ApplicationStep | null = null;
  for (const step of parseSteps(job.application_steps)) {
    if (step.type === "follow_up") continue;
    if (!best || STEP_TYPE_META[step.type].rank >= STEP_TYPE_META[best.type].rank) best = step;
  }
  return best?.type ?? null;
}

/** Latest finished (non follow-up) step, used for "Recruiter call done". */
export function getLastDoneStep(job: Job): ApplicationStep | null {
  const done = parseSteps(job.application_steps).filter(
    (s) => s.type !== "follow_up" && s.done
  );
  return done[done.length - 1] ?? null;
}

function isSameDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export type NextAction =
  | { kind: "review"; step: ApplicationStep }
  | { kind: "upcoming"; step: ApplicationStep; today: boolean }
  | { kind: "suggest_no_response"; waitingDays: number }
  | { kind: "follow_up"; waitingDays: number; reminder: boolean }
  | { kind: "waiting"; waitingDays: number }
  | { kind: "closed" };

/**
 * The single most useful thing to do for an application right now.
 * Order: say how a past step went → today's/next planned step → suggest closing
 * after long silence → follow up → otherwise just show how long you've waited.
 */
export function getNextAction(job: Job, now: number = Date.now()): NextAction {
  if (!isActiveStatus(job.status)) return { kind: "closed" };

  const toReview = getStepsToReview(job, now);
  if (toReview.length > 0) return { kind: "review", step: toReview[toReview.length - 1] };

  const upcoming = getUpcomingStep(job, now);
  if (upcoming) {
    return { kind: "upcoming", step: upcoming, today: isSameDay(toMs(upcoming.at) ?? 0, now) };
  }

  const waitingDays = getWaitingDays(job, now) ?? 0;
  if (waitingDays >= SUGGEST_NO_RESPONSE_DAYS && job.status !== "offer") {
    return { kind: "suggest_no_response", waitingDays };
  }

  const reminderAt = toMs(job.follow_up_at);
  if (reminderAt !== null && reminderAt <= now) {
    return { kind: "follow_up", waitingDays, reminder: true };
  }

  const last = getLastActivity(job, now);
  const threshold =
    last?.kind === "step" ? FOLLOW_UP_AFTER_STEP_DAYS : FOLLOW_UP_AFTER_APPLIED_DAYS;
  // A future reminder means the user already decided when to follow up.
  if (waitingDays >= threshold && reminderAt === null) {
    return { kind: "follow_up", waitingDays, reminder: false };
  }

  return { kind: "waiting", waitingDays };
}

/** True when the application should appear under "Needs action". */
export function needsAction(job: Job, now: number = Date.now()): boolean {
  const action = getNextAction(job, now);
  return (
    action.kind === "review" ||
    action.kind === "follow_up" ||
    action.kind === "suggest_no_response" ||
    (action.kind === "upcoming" && action.today)
  );
}

/** Planned step that should drive next_event_at / next_event_label (kept for Home + sorting). */
export function deriveNextEvent(
  steps: ApplicationStep[],
  now: number = Date.now()
): { next_event_at: string | null; next_event_label: string | null } {
  const next = steps.find((s) => !s.done && s.type !== "follow_up" && (toMs(s.at) ?? 0) > now);
  return next
    ? { next_event_at: next.at, next_event_label: STEP_TYPE_META[next.type].label }
    : { next_event_at: null, next_event_label: null };
}

export interface AppliedCounts {
  needsAction: number;
  active: number;
  closed: number;
  byStatus: Record<AppliedStatus, number>;
}

export function countApplications(jobs: Job[], now: number = Date.now()): AppliedCounts {
  const byStatus = Object.fromEntries(APPLIED_STATUSES.map((s) => [s, 0])) as Record<
    AppliedStatus,
    number
  >;
  let needs = 0;
  for (const job of jobs) {
    if (isAppliedStatus(job.status)) byStatus[job.status]++;
    if (needsAction(job, now)) needs++;
  }
  return {
    needsAction: needs,
    active: ACTIVE_STATUSES.reduce((n, s) => n + byStatus[s], 0),
    closed: CLOSED_STATUSES.reduce((n, s) => n + byStatus[s], 0),
    byStatus,
  };
}
