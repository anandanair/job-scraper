import { describe, expect, it } from "vitest";
import { NO_FILTERS, withFilters } from "./useJobFilters";

const apply = (query: string, part: Partial<typeof NO_FILTERS>) =>
  withFilters(new URLSearchParams(query), { ...NO_FILTERS, ...part }).toString();

describe("withFilters", () => {
  it("keeps the search and sort, and goes back to the first page", () => {
    expect(apply("query=nurse&sort=dream&page=3", { provider: "lever" })).toBe("query=nurse&sort=dream&provider=lever");
  });
  it("drops everything that means no filter", () => {
    expect(apply("provider=lever&interest=true&minScore=50&maxScore=100", {})).toBe("");
  });
  it("keeps scores between 0 and 100", () => {
    expect(apply("", { minScore: "70", maxScore: "" })).toBe("minScore=70&maxScore=100");
    expect(apply("", { minScore: "-5", maxScore: "400" })).toBe("");
  });
});
