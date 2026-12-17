import { describe, expect, it } from "vitest";
import { applyStepMutation } from "./application-steps";

const NOW = new Date("2026-12-17T12:00:00Z").getTime();
const iso = (offsetDays: number) => new Date(NOW + offsetDays * 86_400_000).toISOString();

describe("applyStepMutation", () => {
  it("adding an interview step to an Applied job moves it to Interviewing", () => {
    const { updates, statusChange } = applyStepMutation(
      { status: "applied", application_steps: [], follow_up_at: null },
      { action: "add", type: "recruiter_call", note: "TA screen" },
      NOW
    );
    expect(statusChange).toEqual({ to: "interviewing", note: "Recruiter call" });
    expect(updates.status).toBe("interviewing");
    expect(updates.application_steps).toHaveLength(1);
    expect(updates.application_steps?.[0]).toMatchObject({ done: true, note: "TA screen" });
  });

  it("a future step is planned and becomes the next event", () => {
    const { updates } = applyStepMutation(
      { status: "interviewing", application_steps: [], follow_up_at: null },
      { action: "add", type: "technical", at: iso(2) },
      NOW
    );
    expect(updates.application_steps?.[0].done).toBe(false);
    expect(updates.next_event_at).toBe(iso(2));
    expect(updates.next_event_label).toBe("Technical round");
    expect(updates.status).toBeUndefined();
  });

  it("an offer call moves the job to Offer", () => {
    const { statusChange } = applyStepMutation(
      { status: "interviewing", application_steps: [], follow_up_at: null },
      { action: "add", type: "offer_call" },
      NOW
    );
    expect(statusChange?.to).toBe("offer");
  });

  it("logging a follow-up is done now and clears the reminder", () => {
    const { updates, statusChange } = applyStepMutation(
      { status: "applied", application_steps: [], follow_up_at: iso(-1) },
      { action: "add", type: "follow_up", at: iso(5) },
      NOW
    );
    expect(statusChange).toBeNull();
    expect(updates.follow_up_at).toBeNull();
    expect(updates.application_steps?.[0]).toMatchObject({ type: "follow_up", done: true, at: iso(0) });
  });

  it("updates and deletes steps and recomputes the next event", () => {
    const added = applyStepMutation(
      { status: "interviewing", application_steps: [], follow_up_at: null },
      { action: "add", type: "panel", at: iso(1) },
      NOW
    ).updates.application_steps!;
    const id = added[0].id;

    const reviewed = applyStepMutation(
      { status: "interviewing", application_steps: added, follow_up_at: null },
      { action: "update", id, done: true, feeling: "good" },
      NOW
    );
    expect(reviewed.updates.application_steps?.[0]).toMatchObject({ done: true, feeling: "good" });
    expect(reviewed.updates.next_event_at).toBeNull();

    const removed = applyStepMutation(
      { status: "interviewing", application_steps: added, follow_up_at: null },
      { action: "delete", id },
      NOW
    );
    expect(removed.updates.application_steps).toEqual([]);
  });

  it("rejects unknown steps and types", () => {
    const job = { status: "applied", application_steps: [], follow_up_at: null };
    expect(() => applyStepMutation(job, { action: "delete", id: "nope" }, NOW)).toThrow("Step not found");
    // @ts-expect-error invalid type on purpose
    expect(() => applyStepMutation(job, { action: "add", type: "bogus" }, NOW)).toThrow("Unknown step type");
  });
});
