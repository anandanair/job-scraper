import { describe, expect, it, vi } from "vitest";

const ai = vi.hoisted(() => ({ prompts: [] as string[] }));
vi.mock("@/lib/llm/gateway", async (original) => ({
  ...(await original<typeof import("@/lib/llm/gateway")>()),
  callLLM: async ({ prompt }: { prompt: string }) => {
    ai.prompts.push(prompt);
    return JSON.stringify({ keep: ["1"] });
  },
}));

import { triageLinkedInCandidatesWithLLM } from "@/lib/llm";
import { sanitizePlan } from "@/lib/plan/validate";
import { checkLikes } from "./likes";
import { checkLimits, planLimits, quoteInPosting } from "./limits";
import { wantBlock } from "./prompt";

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

it("tells the explanation and the title check which work they don't want", async () => {
  const avoiding = { ...plan, avoidWork: ["Agency shifts"] };
  const card = { job_id: "1", job_title: "Nurse", company: "Agency", location: null, matchedQueries: [] };
  expect(await triageLinkedInCandidatesWithLLM([card], { queries: [], plan: avoiding })).toEqual(["1"]);
  for (const text of [ai.prompts[0], wantBlock(avoiding)]) expect(text).toMatch(/work they don't want: Agency shifts/i);
});

it("believes a like only with a line from the posting, or from the company research", () => {
  const claims = [{ id: "K1", answer: "yes", quote: "We pay for all your training" }, { id: "K2", answer: "no", quote: "Managers shout a lot" }];
  expect(checkLikes(plan, claims, job.description).map((l) => l.status)).toEqual(["unknown", "unknown"]);
  expect(checkLikes(plan, claims, "We pay for all your training.", "Managers shout a lot.")).toMatchObject([{ status: "yes" }, { status: "no", source: "company" }]);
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
