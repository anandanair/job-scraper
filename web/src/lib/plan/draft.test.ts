import { afterEach, describe, expect, it, vi } from "vitest";
import type { Resume } from "@/types";
import { buildDraftPrompt, draftPlan, planFromDraft, type DraftInput } from "./draft";
import type { InterviewTurn, PlanBasics } from "./interview/types";
import { emptyPlan } from "./types";
import { sanitizePlan } from "./validate";

const resume = {
  location: "Manchester, United Kingdom",
  skills: ["Pastry", "Menu planning"],
  experience: [{ job_title: "Sous Chef", company: "Bistro", start_date: "2020", end_date: "Present" }],
} as unknown as Resume;

const basics: PlanBasics = {
  place: { name: "Lyon", geoId: "" },
  workModes: ["onsite"],
  jobTypes: ["part_time"],
  salaryFloor: { amount: 2500, currency: "EUR", period: "month" },
  workAuthorization: "No visa needed",
  languages: ["French"],
};

const turn = (text: string, answer: string, skipped = false): InterviewTurn => ({
  question: { reaction: "", text, help: "", multiple: false, options: [] },
  answer: { choices: [], text: answer, skipped },
});
const turns = [turn("What next?", "I want to run a kitchen, no weekends"), turn("Languages?", "", true)];

const answer = (over: Record<string, unknown> = {}) => ({
  directions: [
    { name: "Head chef", priority: "main", suggested: false, reason: "ignored", terms: ["Head Chef", "Kitchen Manager"], remote_tags: [] },
    { name: "Cooking teacher", priority: "fine", suggested: true, reason: "You train new cooks.", terms: ["Culinary Instructor"], remote_tags: [] },
  ],
  seniority: [], dealbreakers: [], avoid_work: [], avoid_skills: [], blocked_companies: [], languages: [], no_longer: [], likes: [],
  remote_job_board_fits: false,
  ...over,
});

const input = (over: Partial<DraftInput> = {}): DraftInput => ({ resume, basics, turns, brief: "You want to run a kitchen.", current: emptyPlan(), ...over });
const draft = (over: Record<string, unknown> = {}, on: Partial<DraftInput> = {}) => planFromDraft(answer(over), input(on)).plan;

describe("planFromDraft", () => {
  it("copies the basics and the brief unchanged, whatever the AI says", () => {
    const plan = draft({ brief: "Something else", salary: { amount: 1 }, place: "Paris", job_types: ["full_time"] });
    expect(plan).toMatchObject({
      brief: "You want to run a kitchen.",
      locations: [{ name: "Lyon", workModes: ["onsite"] }],
      jobTypes: ["part_time"],
      salaryFloor: basics.salaryFloor,
      workAuthorization: "No visa needed",
      languages: ["French"],
    });
  });

  it("keeps suggested work switched off, two at most", () => {
    const extra = ["A", "B", "C"].map((n) => ({ name: n, suggested: true, terms: [n] }));
    expect(draft().directions).toMatchObject([
      { name: "Head chef", enabled: true, reason: "" },
      { name: "Cooking teacher", enabled: false, reason: "You train new cooks." },
    ]);
    expect(draft({ directions: [{ name: "Chef", terms: ["chef"] }, ...extra] }).directions.filter((d) => !d.enabled)).toHaveLength(2);
  });

  it("drops a limit without an answer behind it", () => {
    const plan = draft({
      dealbreakers: [{ text: "No weekends", from: 1 }, { text: "No nights", from: 9 }, { text: "No travel", from: 0 }, { text: "No uniform" }],
      languages: [{ text: "English", from: 1 }, { text: "Dutch", from: 2 }], // that question was skipped
      avoid_work: [{ text: "Catering sales", from: 1 }, { text: "Fast food", from: 0 }],
    });
    expect(plan).toMatchObject({ dealbreakers: ["No weekends"], languages: ["French", "English"], avoidWork: ["Catering sales"] });
  });

  it("marks likes that nobody said as guesses", () => {
    const likes = [
      { text: "Seasonal menus", about: "job", weight: "important", from: 1 },
      { text: "Pastry", about: "skill", weight: "nice", from: 0 },
    ];
    expect(draft({ likes }).likes).toMatchObject([
      { text: "Seasonal menus", weight: "important", guessed: false },
      { text: "Pastry", weight: "nice", guessed: true },
    ]);
    const current = sanitizePlan({ likes: [{ text: "pastry", about: "skill", weight: "nice", guessed: false }] });
    expect(draft({ likes }, { current }).likes[1].guessed).toBe(false);
  });

  it("keeps what the user already had, except what they took back", () => {
    const current = sanitizePlan({
      directions: [{ id: "old-id", name: "Head Chef", terms: ["chef"] }],
      dealbreakers: ["No nights", "No travel"], blockedCompanies: ["Acme"],
      sources: [{ id: "linkedin", enabled: false }],
    });
    const plan = draft({ dealbreakers: [{ text: "No weekends", from: 1 }], no_longer: ["no travel"] }, { current });
    expect(plan).toMatchObject({ dealbreakers: ["No nights", "No weekends"], blockedCompanies: ["Acme"] });
    expect(plan.directions[0].id).toBe("old-id");
    expect(plan.sources.find((s) => s.id === "linkedin")?.enabled).toBe(false);
  });
});

describe("draftPlan", () => {
  afterEach(() => vi.restoreAllMocks());

  it("makes a simple plan from the current one, then the resume, when the AI is no use", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const current = sanitizePlan({ directions: [{ name: "Baker", terms: ["baker"] }] });
    expect(await draftPlan(input({ current }), async () => "sorry")).toMatchObject({
      source: "rules",
      plan: { brief: "You want to run a kitchen.", directions: [{ name: "Baker" }], locations: [{ name: "Lyon" }] },
    });
    const failing = async () => { throw new Error("no key"); };
    for (const llm of [failing, null]) {
      expect(await draftPlan(input(), llm)).toMatchObject({ source: "rules", plan: { directions: [{ terms: ["Sous Chef"] }] } });
    }
  });

  it("doesn't put contact details in the prompt", () => {
    const text = buildDraftPrompt(input({ resume: { ...resume, email: "me@example.com", phone: "0161 000" } as Resume }));
    expect(text).toContain("Sous Chef");
    expect(text).toContain("A1. Asked: What next?");
    expect(text).not.toMatch(/me@example|0161/);
  });
});
