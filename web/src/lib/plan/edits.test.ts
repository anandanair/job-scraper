import { describe, expect, it } from "vitest";
import { diffPlans, diffText, planChanges } from "./diff";
import { applyPlanEdits, planForEdits } from "./edits";
import { emptyPlan } from "./types";
import { sanitizePlan } from "./validate";

const plan = sanitizePlan({
  brief: "You want ward work.",
  directions: [
    { id: "nurse", name: "Nurse", terms: ["ward nurse", "staff nurse"] },
    { id: "carer", name: "Carer", priority: "fine", terms: ["carer"] },
  ],
  locations: [{ name: "Leeds", geoId: "123", workModes: ["onsite"] }],
  dealbreakers: ["No nights"],
  salaryFloor: { amount: 2000, currency: "GBP", period: "month" },
  likes: [
    { text: "Small team", about: "job", weight: "nice", guessed: true },
    { text: "Triage", about: "skill", weight: "nice", guessed: false },
  ],
});

describe("applyPlanEdits", () => {
  it("changes what is named and leaves the rest alone", () => {
    const next = applyPlanEdits(plan, [
      { op: "add_direction", name: "Midwife", priority: "main", terms: ["midwife", "ward nurse"] },
      { op: "add_terms", direction: "Nurse", terms: ["Clinic Nurse", "WARD NURSE"] },
      { op: "remove_items", field: "dealbreakers", items: ["no nights"] },
      { op: "add_items", field: "workModes", items: ["hybrid", "on the moon"] },
      { op: "set_salary", amount: 2500, currency: "gbp", period: "month" },
      { op: "set_likes", likes: [{ text: "small team", about: "job", weight: "important" }, { text: "Teaching others", about: "job", weight: "nice" }] },
      { op: "set_work_permission", text: "Need a visa sponsor" },
    ]);
    expect(next.directions.map((d) => [d.id, d.terms])).toEqual([
      ["nurse", ["ward nurse", "staff nurse", "Clinic Nurse"]],
      ["carer", ["carer"]],
      ["midwife", ["midwife"]],
    ]);
    expect(next).toMatchObject({
      brief: plan.brief,
      dealbreakers: [],
      locations: [{ name: "Leeds", geoId: "123", workModes: ["hybrid", "onsite"].sort() }],
      salaryFloor: { amount: 2500, currency: "GBP" },
      workAuthorization: "Need a visa sponsor",
    });
    // Named by the user now, so no longer a guess.
    expect(next.likes.find((l) => l.text === "Small team")).toMatchObject({ weight: "important", guessed: false });
    expect(next.likes.map((l) => l.text).sort()).toEqual(["Small team", "Teaching others", "Triage"]);
  });

  it("ignores edits that point nowhere, aren't allowed or would empty a direction", () => {
    expect(
      applyPlanEdits(plan, [
        { op: "add_terms", direction: "plumber", terms: ["plumber"] },
        { op: "add_direction", name: "Nurse", terms: ["nurse x"] },
        { op: "remove_terms", direction: "carer", terms: ["carer"] },
        { op: "add_items", field: "sources", items: ["yes"] },
        { op: "add_items", field: "constructor", items: ["yes"] },
        { op: "delete_everything" },
        null,
      ])
    ).toEqual(plan);
    expect(applyPlanEdits(plan, "nonsense")).toEqual(plan);
  });

  it("keeps a list of work to avoid, and shows it before and after", () => {
    const next = applyPlanEdits(plan, [{ op: "add_items", field: "avoidWork", items: ["Agency work", "agency work"] }]);
    expect(next.avoidWork).toEqual(["Agency work"]);
    expect(planForEdits(next)).toContain("Agency work");
    expect(planChanges(plan, next).facts).toMatchObject([{ label: "Work you don't want", added: ["Agency work"], removed: [] }]);
    expect(applyPlanEdits(next, [{ op: "remove_items", field: "avoidWork", items: ["agency work"] }])).toEqual(plan);
    expect(applyPlanEdits(next, [{ op: "remove_items", field: "avoidWork", items: ["Agency work"] }], (f) => f === "avoidWork")).toEqual(next);
  });

  it("never touches a protected part", () => {
    const edits = [{ op: "set_salary", amount: 1, currency: "GBP", period: "month" }, { op: "remove_likes", items: ["Triage"] }];
    const next = applyPlanEdits(plan, edits, (field) => field === "salaryFloor");
    expect(next.salaryFloor?.amount).toBe(2000);
    expect(next.likes.map((l) => l.text)).toEqual(["Small team"]);
  });
});

describe("diffPlans", () => {
  it("says in plain words what changed, by section", () => {
    const next = applyPlanEdits(plan, [
      { op: "add_terms", direction: "nurse", terms: ["Clinic Nurse"] },
      { op: "set_priority", direction: "carer", priority: "main" },
      { op: "set_salary", amount: 2500, currency: "GBP", period: "month" },
      { op: "remove_likes", items: ["Triage"] },
    ]);
    const sections = Object.fromEntries(diffPlans(plan, next).map((s) => [s.title, s.items.map((i) => `${i.kind}: ${i.text}`)]));
    expect(sections).toEqual({
      "Kinds of work": ["added: Search words for Nurse: Clinic Nurse", "changed: Carer: fine for now → main goal"],
      Limits: ["changed: Lowest pay: GBP 2,000 a month → GBP 2,500 a month"],
      "What you'd like": ["removed: Triage"],
    });
  });

  it("finds nothing between equal plans, and copes with an empty one", () => {
    expect(diffPlans(plan, plan)).toEqual([]);
    expect(diffPlans({ ...plan, brief: "x" }, plan)).toEqual([]);
    expect(diffPlans(emptyPlan(), plan).length).toBeGreaterThan(2);
  });
});

it("shows the brief sentence by sentence", () => {
  const parts = diffText("You want ward work. No nights. Pay matters.", "You want ward work. Nights are fine. Pay matters.");
  expect(parts.map((p) => [p.kind, p.text.trim()])).toEqual([
    ["same", "You want ward work."],
    ["removed", "No nights."],
    ["added", "Nights are fine."],
    ["same", "Pay matters."],
  ]);
  expect(diffText("", "New.")).toEqual([{ kind: "added", text: "New." }]);
});

it("tells which kinds of work stay, and what a value was before", () => {
  const work = (name: string, terms: string[], priority: "main" | "fine" = "main") => ({ id: name, name, terms, priority, enabled: true, reason: "", remoteTags: [] });
  const before = { ...emptyPlan(), directions: [work("Nursing", ["nurse"]), work("Care", ["carer"]), work("Admin", ["clerk"])], companies: ["acme"] };
  const after = { ...before, directions: [work("Nursing", ["nurse"]), work("Care", ["carer", "care aide"], "fine")], companies: ["globex"] };
  const changes = planChanges(before, after);
  expect(changes.kept.map((d) => d.name)).toEqual(["Nursing"]);
  expect(changes.directions).toMatchObject([
    { kind: "changed", direction: { name: "Care", priority: "fine" }, was: { priority: "main" }, addedTerms: ["care aide"], removedTerms: [] },
    { kind: "removed", direction: { name: "Admin" } },
  ]);
  expect(changes.facts).toEqual([{ section: "Job sites", label: "Companies to check", single: false, added: ["globex"], removed: ["acme"] }]);
});
