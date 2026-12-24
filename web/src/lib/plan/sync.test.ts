import { describe, expect, it } from "vitest";
import { needsSync } from "./changed";
import { syncPlan } from "./sync";
import { sanitizePlan } from "./validate";
import { preparePlan } from "./prepare";

const plan = preparePlan(sanitizePlan({
  brief: "You want ward work. At least GBP 2,000 a month.",
  directions: [{ id: "nurse", name: "Nurse", terms: ["ward nurse"] }],
  locations: [{ name: "Leeds", geoId: "123", workModes: ["onsite"] }],
  salaryFloor: { amount: 2000, currency: "GBP", period: "month" },
}));
const pay = (amount: number) => ({ amount, currency: "GBP", period: "month" as const });
const ai = (answer: object) => {
  const prompts: string[] = [];
  return { prompts, llm: async ({ prompt }: { prompt: string }) => (prompts.push(prompt), JSON.stringify({ brief: "", edits: [], clashes: [], ...answer })) };
};

it("needs no AI when nothing the brief talks about changed", async () => {
  const words = { ...plan, directions: [{ ...plan.directions[0], terms: ["staff nurse"], enabled: false }], companies: ["nhs"], dreamMode: true };
  expect(needsSync(plan, words)).toBe(false);
  expect(needsSync(plan, { ...plan, brief: "", salaryFloor: null })).toBe(false);
  const { llm, prompts } = ai({});
  expect(await syncPlan(plan, words, llm)).toEqual({ plan: words, clashes: [] });
  expect(prompts).toEqual([]);
});

describe("syncPlan", () => {
  it("rewrites only the brief after the details were edited", async () => {
    const edited = { ...plan, salaryFloor: pay(2500) };
    const { llm, prompts } = ai({ brief: "You want ward work. At least GBP 2,500 a month.", edits: [{ op: "set_salary", amount: 1, currency: "GBP", period: "month" }] });
    expect((await syncPlan(plan, edited, llm)).plan).toEqual({ ...edited, brief: "You want ward work. At least GBP 2,500 a month." });
    expect(prompts[0]).toContain("GBP 2,000 a month → GBP 2,500 a month");
  });

  it("changes only details after the brief was edited", async () => {
    const edited = { ...plan, brief: "You want ward work without nights." };
    const { llm } = ai({ brief: "Mine is better", edits: [{ op: "add_items", field: "dealbreakers", items: ["No nights"] }] });
    expect((await syncPlan(plan, edited, llm)).plan).toEqual({ ...edited, dealbreakers: ["No nights"] });
  });

  it("protects what the user edited when both sides changed, and passes on what still clashes", async () => {
    const edited = { ...plan, brief: "At least GBP 3,000.", salaryFloor: pay(2500) };
    const { llm } = ai({
      edits: [{ op: "set_salary", amount: 3000, currency: "GBP", period: "month" }, { op: "add_items", field: "languages", items: ["English"] }],
      clashes: ["The text says 3,000, the lowest pay is 2,500."],
    });
    const { plan: next, clashes } = await syncPlan(plan, edited, llm);
    expect(next).toMatchObject({ brief: "At least GBP 3,000.", salaryFloor: { amount: 2500 }, languages: ["English"] });
    expect(clashes).toHaveLength(1);
  });

  it("fails on an unreadable answer instead of saving something else", async () => {
    await expect(syncPlan(plan, { ...plan, salaryFloor: null }, async () => "no")).rejects.toThrow(/read/);
    await expect(syncPlan(plan, { ...plan, salaryFloor: null }, ai({ brief: "" }).llm)).rejects.toThrow(/read/);
  });
});
