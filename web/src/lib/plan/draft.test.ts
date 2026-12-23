import { describe, expect, it, vi } from "vitest";
import type { Resume } from "@/types";
import { buildDraftPrompt, draftPlan, planFromDraft } from "./draft";
import { emptyPlan } from "./types";
import { sanitizePlan } from "./validate";

const resume = {
  location: "Manchester, United Kingdom",
  skills: ["Pastry", "Menu planning"],
  experience: [{ job_title: "Sous Chef", company: "Bistro", start_date: "2020", end_date: "Present" }],
} as unknown as Resume;

const answer = (over: Record<string, unknown> = {}) => ({
  directions: [
    { name: "Head chef", priority: "main", suggested: false, reason: "", terms: ["Head Chef", "Kitchen Manager"], remote_tags: [] },
    { name: "Cooking teacher", priority: "fine", suggested: true, reason: "You train new cooks.", terms: ["Culinary Instructor"], remote_tags: [] },
  ],
  place: "", work_modes: [], job_types: [], seniority: [], salary: { amount: 0, currency: "", period: "month" }, languages: [],
  work_authorization: "", dealbreakers: [], avoid_skills: [], blocked_companies: [], favourite_skills: [], culture: [], notes: "",
  remote_job_board_fits: false,
  ...over,
});

const draft = (a: Record<string, unknown> | null, words: string, current = emptyPlan()) => planFromDraft(a, words, resume, current).plan;

describe("planFromDraft", () => {
  it("keeps suggestions switched off and leaves unstated things empty", () => {
    const plan = draft(answer(), "I want to run a kitchen");
    expect(plan.directions).toMatchObject([
      { name: "Head chef", enabled: true, reason: "" },
      { name: "Cooking teacher", enabled: false, reason: "You train new cooks." },
    ]);
    expect(plan).toMatchObject({ salaryFloor: null, dealbreakers: [], languages: [], seniority: [], jobTypes: [], dreamMode: false });
    expect(plan.locations[0].name).toMatch(/United Kingdom|Manchester/);
    expect(plan.sources.map((s) => [s.id, s.enabled])).toEqual([["linkedin", true], ["remote_ok", false], ["ats", false]]);
    expect(plan.sources.every((s) => s.reason)).toBe(true);
  });

  it("offers at most two suggestions", () => {
    const extra = ["A", "B", "C"].map((n) => ({ name: n, suggested: true, terms: [n] }));
    const plan = draft(answer({ directions: [{ name: "Chef", terms: ["chef"] }, ...extra] }), "chef");
    expect(plan.directions.filter((d) => !d.enabled)).toHaveLength(2);
  });

  it("only believes pay and places that are in the user's words", () => {
    const salary = { amount: 45000, currency: "GBP", period: "year" };
    expect(draft(answer({ salary }), "At least 45k").salaryFloor).toEqual(salary);
    expect(draft(answer({ salary }), "At least £45,000 a year").salaryFloor).toEqual(salary);
    expect(draft(answer({ salary }), "Good pay").salaryFloor).toBeNull();
    expect(draft(answer({ salary }), "I am at 145000 now").salaryFloor).toBeNull();
    expect(draft(answer({ place: "Germany" }), "I'm moving to Germany").locations[0].name).toBe("Germany");
    expect(draft(answer({ place: "Germany" }), "Somewhere new").locations[0].name).not.toBe("Germany");
  });

  it("adds no limits when the user wrote nothing", () => {
    const plan = draft(answer({ dealbreakers: ["No weekends"], languages: ["French"], work_authorization: "EU", culture: ["Kind"] }), "");
    expect(plan).toMatchObject({ dealbreakers: [], languages: [], workAuthorization: "", culture: [] });
  });

  it("keeps limits the user already had", () => {
    const current = sanitizePlan({
      dealbreakers: ["No nights"], blockedCompanies: ["Acme"], salaryFloor: { amount: 3000, currency: "GBP", period: "month" },
      locations: [{ name: "Paris", workModes: ["onsite"] }], sources: [{ id: "linkedin", enabled: false }], dreamMode: true,
    });
    const plan = draft(answer({ dealbreakers: ["No weekends"] }), "No weekends please", current);
    expect(plan).toMatchObject({ dealbreakers: ["No nights", "No weekends"], blockedCompanies: ["Acme"], salaryFloor: { amount: 3000 }, dreamMode: true });
    expect(plan.locations[0]).toMatchObject({ workModes: ["onsite"] });
    expect(plan.sources.find((s) => s.id === "linkedin")?.enabled).toBe(false);
  });
});

describe("draftPlan", () => {
  it("falls back to the current plan, then to the resume, when the AI is no use", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const current = sanitizePlan({ directions: [{ name: "Baker", terms: ["baker"] }] });
    const bad = await draftPlan({ words: "bread", resume, current }, async () => "sorry");
    expect(bad).toMatchObject({ source: "rules", plan: { ownWords: "bread", directions: [{ name: "Baker" }] } });
    const failed = await draftPlan({ words: "", resume, current: emptyPlan() }, async () => { throw new Error("no key"); });
    expect(failed).toMatchObject({ source: "rules", plan: { directions: [{ terms: ["Sous Chef"] }] } });
    vi.restoreAllMocks();
  });

  it("doesn't put contact details in the prompt", () => {
    const text = buildDraftPrompt("x", { ...resume, email: "me@example.com", phone: "0161 000" } as Resume, emptyPlan());
    expect(text).toContain("Sous Chef");
    expect(text).not.toMatch(/me@example|0161/);
  });
});
