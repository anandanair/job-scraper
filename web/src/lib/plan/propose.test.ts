import { describe, expect, it } from "vitest";
import { applyPlanChanges, proposePlanChanges, readPlanChanges } from "./propose";
import { sanitizePlan } from "./validate";

const plan = sanitizePlan({
  directions: [
    { id: "nurse", name: "Nurse", terms: ["ward nurse", "staff nurse"] },
    { id: "carer", name: "Carer", priority: "fine", terms: ["carer"] },
  ],
  locations: [{ name: "Leeds", workModes: ["onsite"] }],
  dealbreakers: ["No nights"],
  salaryFloor: { amount: 2000, currency: "GBP", period: "month" },
});

const read = (changes: object[], p = plan) => readPlanChanges(changes.map((c, i) => ({ id: `c${i + 1}`, reason: "Because", ...c })), p);

describe("readPlanChanges", () => {
  it("describes each edit in plain words", () => {
    expect(
      read([
        { op: "add_terms", direction: "nurse", terms: ["Clinic Nurse", "WARD NURSE"] },
        { op: "set_priority", direction: "Carer", priority: "main" },
        { op: "set_salary", amount: 2500, currency: "gbp", period: "month" },
        { op: "add_items", field: "workModes", items: ["hybrid", "on the moon"] },
      ]).map((c) => c.label)
    ).toEqual([
      "Also search “Clinic Nurse” for “Nurse”",
      "Make “Carer” a main goal",
      "Change the lowest pay from GBP 2,000 a month to GBP 2,500 a month",
      "Add “hybrid” to ways of working",
    ]);
  });

  it("drops edits that change nothing, point nowhere or aren't allowed", () => {
    expect(
      read([
        { op: "add_terms", direction: "nurse", terms: ["Ward Nurse"] },
        { op: "add_terms", direction: "plumber", terms: ["plumber"] },
        { op: "add_direction", name: "Nurse", terms: ["nurse x"] },
        { op: "remove_terms", direction: "carer", terms: ["carer"] },
        { op: "add_items", field: "dreamMode", items: ["yes"] },
        { op: "add_items", field: "constructor", items: ["yes"] },
        { op: "delete_everything" },
      ])
    ).toEqual([]);
    expect(readPlanChanges("nonsense", plan)).toEqual([]);
  });
});

describe("applyPlanChanges", () => {
  const changes = read([
    { op: "add_direction", name: "Midwife", priority: "main", terms: ["midwife"] },
    { op: "add_terms", direction: "nurse", terms: ["clinic nurse"] },
    { op: "remove_items", field: "dealbreakers", items: ["no nights"] },
    { op: "remove_direction", direction: "carer" },
  ]);

  it("applies only what was accepted", () => {
    const next = applyPlanChanges(plan, changes, ["c1", "c3"]);
    expect(next.directions.map((d) => d.id)).toEqual(["nurse", "carer", "midwife"]);
    expect(next.directions[0].terms).toEqual(["ward nurse", "staff nurse"]);
    expect(next.dealbreakers).toEqual([]);
    expect(applyPlanChanges(plan, changes, [])).toEqual(plan);
  });

  it("keeps edits the user made by hand after the proposal", () => {
    const edited = sanitizePlan({
      ...plan,
      directions: [{ ...plan.directions[0], name: "Senior nurse", terms: ["charge nurse"] }],
      dealbreakers: ["No nights", "No weekends"],
    });
    const next = applyPlanChanges(edited, changes, ["c1", "c2", "c3", "c4"]);
    expect(next.directions[0]).toMatchObject({ name: "Senior nurse", terms: ["charge nurse", "clinic nurse"] });
    expect(next.dealbreakers).toEqual(["No weekends"]);
  });
});

it("numbers the AI's changes itself and rejects an unreadable answer", async () => {
  const input = { plan, resume: null, request: "Also clinics" };
  const change = { id: "same", op: "add_terms", direction: "nurse", reason: "You asked" };
  const answer = JSON.stringify({ changes: [{ ...change, terms: ["a"] }, { ...change, terms: ["b"] }] });
  expect((await proposePlanChanges(input, async () => answer)).map((c) => c.id)).toEqual(["c1", "c2"]);
  await expect(proposePlanChanges(input, async () => "no")).rejects.toThrow(/read/);
  expect(await proposePlanChanges(input, async () => '{"changes":[]}')).toEqual([]);
});
