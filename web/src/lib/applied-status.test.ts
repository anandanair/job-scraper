import { describe, expect, it } from "vitest";
import type { ApplicationStep, Job } from "@/types";
import {
  countApplications,
  deriveNextEvent,
  getNextAction,
  getReachedStep,
  getWaitingDays,
  needsAction,
  parseSteps,
} from "./applied-status";

const NOW = new Date("2026-12-17T12:00:00Z").getTime();
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const daysAhead = (d: number) => new Date(NOW + d * 86_400_000).toISOString();

function step(partial: Partial<ApplicationStep>): ApplicationStep {
  return {
    id: Math.random().toString(36).slice(2),
    type: "recruiter_call",
    at: daysAgo(1),
    done: true,
    created_at: daysAgo(1),
    ...partial,
  };
}

function job(partial: Partial<Job>): Job {
  return {
    job_id: "j1",
    company: "Acme",
    job_title: "Engineer",
    status: "applied",
    application_date: daysAgo(1),
    status_history: [],
    application_steps: [],
    ...partial,
  } as Job;
}

describe("parseSteps", () => {
  it("drops invalid entries and sorts by time", () => {
    const steps = parseSteps([
      step({ id: "b", at: daysAgo(1) }),
      { id: "x", type: "nope", at: daysAgo(2) },
      step({ id: "a", at: daysAgo(3) }),
      null,
    ]);
    expect(steps.map((s) => s.id)).toEqual(["a", "b"]);
  });
});

describe("getNextAction", () => {
  it("asks how a past planned step went first", () => {
    const j = job({ application_steps: [step({ type: "technical", at: daysAgo(1), done: false })] });
    expect(getNextAction(j, NOW).kind).toBe("review");
    expect(needsAction(j, NOW)).toBe(true);
  });

  it("shows the upcoming step and flags it when it is today", () => {
    const later = job({ application_steps: [step({ at: daysAhead(3), done: false })] });
    expect(getNextAction(later, NOW)).toMatchObject({ kind: "upcoming", today: false });
    expect(needsAction(later, NOW)).toBe(false);

    const today = job({
      application_steps: [step({ at: new Date(NOW + 2 * 3_600_000).toISOString(), done: false })],
    });
    expect(getNextAction(today, NOW)).toMatchObject({ kind: "upcoming", today: true });
    expect(needsAction(today, NOW)).toBe(true);
  });

  it("nudges a follow-up after 7 quiet days while Applied", () => {
    expect(getNextAction(job({ application_date: daysAgo(6) }), NOW).kind).toBe("waiting");
    expect(getNextAction(job({ application_date: daysAgo(7) }), NOW)).toMatchObject({
      kind: "follow_up",
      waitingDays: 7,
    });
  });

  it("nudges sooner (5 days) after an interview step — the TA call example", () => {
    const j = job({
      status: "interviewing",
      application_date: daysAgo(20),
      application_steps: [step({ type: "recruiter_call", at: daysAgo(5), done: true })],
    });
    expect(getWaitingDays(j, NOW)).toBe(5);
    expect(getNextAction(j, NOW).kind).toBe("follow_up");
  });

  it("restarts the waiting count after a follow-up is logged", () => {
    const j = job({
      application_date: daysAgo(10),
      application_steps: [step({ type: "follow_up", at: daysAgo(1), done: true })],
    });
    expect(getNextAction(j, NOW)).toMatchObject({ kind: "waiting", waitingDays: 1 });
  });

  it("respects a future reminder and fires when it is due", () => {
    const future = job({ application_date: daysAgo(10), follow_up_at: daysAhead(2) });
    expect(getNextAction(future, NOW).kind).toBe("waiting");
    const due = job({ application_date: daysAgo(2), follow_up_at: daysAgo(0.1) });
    expect(getNextAction(due, NOW)).toMatchObject({ kind: "follow_up", reminder: true });
  });

  it("suggests No response after 30 quiet days, but never for offers", () => {
    expect(getNextAction(job({ application_date: daysAgo(30) }), NOW).kind).toBe("suggest_no_response");
    expect(getNextAction(job({ status: "offer", application_date: daysAgo(40) }), NOW).kind).toBe(
      "follow_up"
    );
  });

  it("does nothing for closed applications", () => {
    expect(getNextAction(job({ status: "rejected", application_date: daysAgo(40) }), NOW).kind).toBe(
      "closed"
    );
  });
});

describe("helpers", () => {
  it("finds the furthest step reached, ignoring follow-ups", () => {
    const j = job({
      application_steps: [
        step({ type: "recruiter_call", at: daysAgo(9) }),
        step({ type: "technical", at: daysAgo(5) }),
        step({ type: "follow_up", at: daysAgo(1) }),
      ],
    });
    expect(getReachedStep(j)).toBe("technical");
  });

  it("derives next_event from the earliest future planned step", () => {
    const steps = parseSteps([
      step({ type: "final_round", at: daysAhead(5), done: false }),
      step({ type: "technical", at: daysAhead(2), done: false }),
      step({ type: "recruiter_call", at: daysAgo(2), done: true }),
    ]);
    expect(deriveNextEvent(steps, NOW)).toEqual({
      next_event_at: daysAhead(2),
      next_event_label: "Technical round",
    });
    expect(deriveNextEvent([], NOW)).toEqual({ next_event_at: null, next_event_label: null });
  });

  it("counts active, closed and needs-action applications", () => {
    const counts = countApplications(
      [
        job({ application_date: daysAgo(8) }),
        job({ status: "interviewing" }),
        job({ status: "rejected" }),
        job({ status: "no_response" }),
      ],
      NOW
    );
    expect(counts).toMatchObject({ active: 2, closed: 2, needsAction: 1 });
    expect(counts.byStatus.no_response).toBe(1);
  });
});
