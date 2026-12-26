import { beforeEach, describe, expect, it, vi } from "vitest";

const ai = vi.hoisted(() => ({ answer: {} as unknown, prompts: [] as string[] }));
vi.mock("@/lib/llm/gateway", async (original) => ({
  ...(await original<typeof import("@/lib/llm/gateway")>()),
  callLLM: async ({ prompt }: { prompt: string }) => {
    ai.prompts.push(prompt);
    return JSON.stringify(ai.answer);
  },
}));

import { evaluateJobFit, scoreJobWithResume, triageLinkedInCandidatesWithLLM } from "@/lib/llm";
import { sanitizePlan } from "@/lib/plan/validate";
import type { CompanyProfile } from "@/types";
import { checkLimits, planLimits, quoteInPosting } from "./limits";

const plan = sanitizePlan({
  brief: "You want to look after children",
  likes: [
    { text: "Paid training", about: "job", weight: "important" },
    { text: "Kind managers", about: "company", weight: "nice" },
  ],
  directions: [
    { id: "paeds", name: "Paediatric nurse", terms: ["paediatric nurse"] },
    { id: "ward", name: "Ward nurse", priority: "fine", terms: ["ward nurse"] },
    { id: "off", name: "Hidden", enabled: false, terms: ["hidden word"] },
  ],
  locations: [{ name: "Singapore", workModes: ["onsite"] }],
  dealbreakers: ["No night shifts"],
  salaryFloor: { amount: 4000, currency: "SGD", period: "month" },
  languages: ["English", "Mandarin"],
});

const job = {
  job_title: "Staff Nurse",
  company: "City Hospital",
  location: "Singapore",
  description: "You will work **rotating night shifts**, including weekends.\n\nMust speak Malay.",
};

const scores = {
  hard_skills_score: 32, experience_score: 28, seniority_score: 12, culture_fit_score: 8, // 80
  want_direction_score: 36, want_level_score: 14, want_setup_score: 13, want_company_score: 2, // 63, and 7 for a neutral company and 14 for neutral likes: 84
  direction: "D1",
  want_summary: "This is the work you asked for.",
  matched_skills: ["Triage"],
  skill_gaps: [],
};

beforeEach(() => {
  ai.prompts = [];
  ai.answer = { score_breakdown: scores };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("evaluateJobFit with a plan", () => {
  it("scores both parts with one prompt and names the direction", async () => {
    const r = await evaluateJobFit("RESUME TEXT", job, plan, null, 4);
    expect(r).toMatchObject({
      resume_score: 80,
      dream_score: 84,
      total_score: 82,
      score_breakdown: { direction: "paeds", direction_name: "Paediatric nurse", plan_version: 4, limits: [], want_company_score: 7, want_likes_score: 14 },
    });
    expect(ai.prompts).toHaveLength(1);
    const prompt = ai.prompts[0];
    for (const text of ["RESUME TEXT", "D1. Paediatric nurse [main goal]", "D2. Ward nurse [fine for now]", "look after children", "L1. No night shifts", "K1. Paid training", "K2. Kind managers", "English, Mandarin"]) {
      expect(prompt).toContain(text);
    }
    expect(prompt).not.toContain("hidden word");
    expect(prompt).not.toMatch(/tech stack|github|engineer/i);
  });

  it("tells scoring and the title check which work they don't want", async () => {
    const avoiding = { ...plan, avoidWork: ["Agency shifts"] };
    await evaluateJobFit("RESUME TEXT", job, avoiding, null);
    ai.answer = { keep: ["1"] };
    const card = { job_id: "1", job_title: "Nurse", company: "Agency", location: null, matchedQueries: [] };
    expect(await triageLinkedInCandidatesWithLLM([card], { queries: [], plan: avoiding })).toEqual(["1"]);
    for (const prompt of ai.prompts) expect(prompt).toMatch(/work they don't want: Agency shifts/i);
    expect(ai.prompts).toHaveLength(2);
  });

  it("counts a broken limit only when its line is in the posting", async () => {
    const claim = (quote: string) => ({ score_breakdown: { ...scores, limits: [{ id: "L1", status: "broken", quote }] } });
    ai.answer = claim("You will work rotating night shifts, including weekends");
    const real = await evaluateJobFit("R", job, plan);
    expect(real).toMatchObject({ total_score: 49, dream_score: 84, score_breakdown: { limits: [{ status: "broken" }] } });
    ai.answer = claim("Permanent night duty required for all staff");
    const invented = await evaluateJobFit("R", job, plan);
    expect(invented).toMatchObject({ total_score: 82, score_breakdown: { limits: [{ limit: "No night shifts", status: "unclear", quote: null }] } });
  });

  it("lowers work that is fine for now", async () => {
    ai.answer = { score_breakdown: { ...scores, direction: "D2" } };
    expect(await evaluateJobFit("R", job, plan)).toMatchObject({ dream_score: 74, score_breakdown: { direction: "ward" } });
  });

  it("uses company research only in dream mode", async () => {
    const company = { company_name: "City Hospital", glassdoor_rating: 2.1, culture_summary: "Staff report burnout" } as CompanyProfile;
    const without = await evaluateJobFit("R", job, plan, company);
    expect(ai.prompts[0]).not.toContain("burnout");
    expect(without?.score_breakdown.company_intel).toBeUndefined();
    const dream = await evaluateJobFit("R", job, { ...plan, dreamMode: true }, company);
    expect(ai.prompts[1]).toContain("burnout");
    expect(dream).toMatchObject({ dream_score: 79, score_breakdown: { want_company_score: 2, company_intel: { glassdoor_rating: 2.1 } } });
  });

  it("believes a like only with a line from the posting, or from the company research in dream mode", async () => {
    ai.answer = {
      score_breakdown: { ...scores, likes: [
        { id: "K1", answer: "yes", quote: "We pay for all your training" },
        { id: "K2", answer: "no", quote: "Staff report burnout" },
      ] },
    };
    const company = { company_name: "City Hospital", glassdoor_rating: 2.1, culture_summary: "Staff report burnout" } as CompanyProfile;
    const without = await evaluateJobFit("R", job, plan, company);
    expect(without?.score_breakdown).toMatchObject({ want_likes_score: 14, likes: [{ status: "unknown", quote: null }, { status: "unknown" }] });
    const dream = await evaluateJobFit("R", job, { ...plan, dreamMode: true }, company);
    expect(dream?.score_breakdown).toMatchObject({
      want_likes_score: 9,
      likes: [{ like: "Paid training", status: "unknown" }, { like: "Kind managers", status: "no", quote: "Staff report burnout", source: "company" }],
    });
    const training = await evaluateJobFit("R", { ...job, description: "We pay for all your training." }, plan);
    expect(training?.score_breakdown).toMatchObject({ want_likes_score: 18, likes: [{ status: "yes", weight: "important" }, {}] });
  });

  it("gives no result when the AI leaves out part of the rubric", async () => {
    ai.answer = { score_breakdown: { ...scores, want_level_score: undefined } };
    expect(await evaluateJobFit("R", job, plan)).toBeNull();
  });
});

it("asks only whether they can get it for a tailored resume", async () => {
  expect(await scoreJobWithResume("R", job)).toBe(80);
  expect(ai.prompts[0]).not.toContain("QUESTION 2");
  expect(ai.prompts[0]).not.toContain("want_");
});

describe("quoteInPosting", () => {
  const posting = "**Requirements:** Must be able to lift 25 kg,\n work on-site 5 days & hold a licence. 夜勤あり（月4回程度）";
  it("ignores formatting, case and line breaks", () => {
    expect(quoteInPosting("must be able to lift 25 kg, work on-site 5 days", posting)).toBe(true);
    expect(quoteInPosting("Must be able to lift ... hold a licence", posting)).toBe(true);
    expect(quoteInPosting("夜勤あり", posting)).toBe(true);
  });
  it("rejects invented lines, scraps and parts of words", () => {
    expect(quoteInPosting("Must work weekends", posting)).toBe(false);
    expect(quoteInPosting("a", posting)).toBe(false);
    expect(quoteInPosting("...", posting)).toBe(false);
    expect(quoteInPosting("ust be able to lif", posting)).toBe(false);
  });
});

describe("checkLimits", () => {
  const pay = (max: number | null, currency = "SGD") => ({ salary_max: max, salary_currency: currency, salary_period: "month" });
  const salaryId = planLimits(plan).find((l) => l.kind === "salary")!.id;
  const claim = [{ id: salaryId, status: "broken", quote: "Must speak Malay." }];

  it("compares stated pay in code, whatever the AI claims", () => {
    expect(checkLimits(plan, claim, job.description, pay(4500))).toEqual([]);
    expect(checkLimits(plan, [], job.description, pay(3000))).toMatchObject([{ status: "broken", quote: "Pays up to SGD 3,000 a month" }]);
  });
  it("relies on a quote when the pay can't be compared", () => {
    expect(checkLimits(plan, [{ ...claim[0], quote: "Pay is 20 an hour" }], "Pay is 20 an hour", pay(null))).toMatchObject([{ status: "broken" }]);
    expect(checkLimits(plan, [], job.description, pay(1000, "USD"))).toEqual([]);
  });
  it("ignores limits the user doesn't have", () => {
    expect(checkLimits(plan, [{ id: "L9", status: "broken", quote: "Must speak Malay." }, null, "x"], job.description, {})).toEqual([]);
    expect(checkLimits(sanitizePlan({}), claim, job.description, {})).toEqual([]);
  });
});
