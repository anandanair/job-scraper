import { expect, it } from "vitest";
import { emptyPlan, type PlanDirection } from "./types";
import { planUsage } from "./usage";

const direction = (id: string, terms: string[], enabled = true): PlanDirection => ({
  id, name: id, priority: "main", enabled, reason: "", terms, remoteTags: [],
});

it("counts the searches one run makes, not every search word", () => {
  const words = (from: string, n: number) => Array.from({ length: n }, (_, i) => `${from} ${i}`);
  const plan = {
    ...emptyPlan(),
    directions: [direction("a", words("nurse", 3)), direction("off", words("cook", 4), false)],
    sources: [
      { id: "linkedin" as const, enabled: true, reason: "" },
      { id: "remote_ok" as const, enabled: false, reason: "" },
    ],
  };
  expect(planUsage(plan)).toEqual({ sources: ["linkedin"], searches: 3, dreamMode: false });
  expect(planUsage({ ...plan, directions: [direction("a", words("nurse", 9)), direction("b", words("carer", 9))] }).searches).toBe(8);
});
