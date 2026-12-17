import type { ApplicationStep, ApplicationStepType, Job, StepContact, StepFeeling } from "@/types";
import {
  AppliedStatus,
  STEP_TYPE_META,
  deriveNextEvent,
  parseSteps,
} from "@/lib/applied-status";

export type StepMutation =
  | {
      action: "add";
      type: ApplicationStepType;
      at?: string | null;
      done?: boolean;
      feeling?: StepFeeling | null;
      note?: string | null;
      contact?: StepContact | null;
    }
  | {
      action: "update";
      id: string;
      type?: ApplicationStepType;
      at?: string;
      done?: boolean;
      feeling?: StepFeeling | null;
      note?: string | null;
      contact?: StepContact | null;
    }
  | { action: "delete"; id: string };

export interface StepMutationResult {
  /** Columns to write back to the jobs row. */
  updates: Pick<Job, "application_steps" | "next_event_at" | "next_event_label"> &
    Partial<Pick<Job, "status" | "follow_up_at">>;
  /** Set when the stage changed, so the caller can append status history. */
  statusChange: { to: AppliedStatus; note: string } | null;
}

const FEELINGS: StepFeeling[] = ["good", "unsure", "bad"];

function cleanText(value: unknown, max = 1000): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, max);
  return trimmed || null;
}

function cleanContact(value: unknown): StepContact | null {
  if (!value || typeof value !== "object") return null;
  const c = value as StepContact;
  const contact: StepContact = {};
  const name = cleanText(c.name, 120);
  const email = cleanText(c.email, 200);
  const url = cleanText(c.url, 500);
  if (name) contact.name = name;
  if (email) contact.email = email;
  if (url) contact.url = url;
  return Object.keys(contact).length ? contact : null;
}

function cleanDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

function newId(): string {
  return `step_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Applies an add/update/delete to an application's steps and works out the side effects:
 * - an interview-type step moves "Applied" → "Interviewing"
 * - an offer call moves "Applied"/"Interviewing" → "Offer"
 * - "I followed up" clears a pending follow-up reminder
 * - next_event_at/label always mirror the earliest planned future step
 * Throws an Error with a user-facing message for invalid input.
 */
export function applyStepMutation(
  job: Pick<Job, "status" | "application_steps" | "follow_up_at">,
  mutation: StepMutation,
  now: number = Date.now()
): StepMutationResult {
  const steps = parseSteps(job.application_steps);
  let touchedType: ApplicationStepType | null = null;
  let clearReminder = false;

  if (mutation.action === "add") {
    if (!(mutation.type in STEP_TYPE_META)) throw new Error("Unknown step type");
    const isFollowUp = mutation.type === "follow_up";
    const at = isFollowUp ? new Date(now).toISOString() : cleanDate(mutation.at) ?? new Date(now).toISOString();
    const done = isFollowUp ? true : mutation.done ?? new Date(at).getTime() <= now;
    const feeling = FEELINGS.includes(mutation.feeling as StepFeeling) ? mutation.feeling : null;
    steps.push({
      id: newId(),
      type: mutation.type,
      at,
      done,
      feeling: done ? feeling : null,
      note: cleanText(mutation.note),
      contact: cleanContact(mutation.contact),
      created_at: new Date(now).toISOString(),
    });
    touchedType = mutation.type;
    clearReminder = isFollowUp;
  } else {
    const index = steps.findIndex((s) => s.id === mutation.id);
    if (index === -1) throw new Error("Step not found");
    if (mutation.action === "delete") {
      steps.splice(index, 1);
    } else {
      const current = steps[index];
      const next: ApplicationStep = { ...current };
      if (mutation.type && mutation.type in STEP_TYPE_META) next.type = mutation.type;
      if (mutation.at !== undefined) next.at = cleanDate(mutation.at) ?? current.at;
      if (mutation.done !== undefined) next.done = Boolean(mutation.done);
      if (mutation.feeling !== undefined) {
        next.feeling = FEELINGS.includes(mutation.feeling as StepFeeling) ? mutation.feeling : null;
      }
      if (mutation.note !== undefined) next.note = cleanText(mutation.note);
      if (mutation.contact !== undefined) next.contact = cleanContact(mutation.contact);
      steps[index] = next;
      touchedType = next.type;
    }
  }

  const sorted = parseSteps(steps);
  const updates: StepMutationResult["updates"] = {
    application_steps: sorted,
    ...deriveNextEvent(sorted, now),
  };
  if (clearReminder && job.follow_up_at) updates.follow_up_at = null;

  let statusChange: StepMutationResult["statusChange"] = null;
  if (touchedType && mutation.action === "add") {
    const label = STEP_TYPE_META[touchedType].label;
    if (touchedType === "offer_call" && (job.status === "applied" || job.status === "interviewing")) {
      statusChange = { to: "offer", note: label };
    } else if (STEP_TYPE_META[touchedType].interview && job.status === "applied") {
      statusChange = { to: "interviewing", note: label };
    }
  }
  if (statusChange) updates.status = statusChange.to;

  return { updates, statusChange };
}
