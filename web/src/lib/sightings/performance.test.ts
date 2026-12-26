import { describe, expect, it } from "vitest";
import { emptyPlan } from "@/lib/plan/types";
import { buildShareText, groupByDirection, isWeakSearch, searchPerformance, shareIssueUrl } from "./performance";

const row = (source: string, search_words: string[], status: string) => ({ source, search_words, status });
const perf = searchPerformance(
  [
    ...Array.from({ length: 5 }, () => row("linkedin", ["senior secret title"], "no")),
    row("linkedin", ["senior secret title", "other"], "waiting"),
    row("greenhouse", [], "good"),
    row("greenhouse", [], "maybe"),
    row("greenhouse", [], "closed"),
    row("remote_ok", ["nursing"], "good"),
  ],
  30
);

describe("search performance", () => {
  it("counts a job for every search that showed it, and once in the totals", () => {
    expect(perf.totals).toEqual({ seen: 10, checked: 8, good: 2 });
    const [secret, boards] = perf.searches;
    expect(secret).toMatchObject({ sourceLabel: "LinkedIn", seen: 6, checked: 5, good: 0, goodRate: 0 });
    expect(boards).toMatchObject({ query: "", seen: 3, checked: 2, good: 1, goodRate: 50 });
    expect(perf.searches.find((s) => s.query === "other")).toMatchObject({ seen: 1, checked: 0, goodRate: null });
    expect(perf.searches.filter(isWeakSearch)).toEqual([secret]);
  });

  it("handles an empty queue", () => {
    expect(searchPerformance([], 30)).toEqual({ days: 30, searches: [], totals: { seen: 0, checked: 0, good: 0 } });
  });

  it("shares counts without search terms", () => {
    const text = buildShareText(perf);
    expect(text).not.toContain("secret");
    expect(text).toContain("| Search 1 | LinkedIn | 6 | 5 | 0 | 0% |");
    expect(text).toContain("| No search term | Greenhouse |");
    expect(shareIssueUrl(text)).toMatch(/\/issues\/new\?title=/);
  });

  it("groups searches under the plan's directions, with the rest last", () => {
    const direction = { id: "d", name: "Secrets", priority: "main" as const, enabled: true, reason: "", terms: ["Senior Secret Title"], remoteTags: ["nursing"] };
    const plan = { ...emptyPlan(), directions: [{ ...direction, id: "unused", name: "Unused", terms: ["unused"], remoteTags: [] }, direction] };
    expect(groupByDirection(perf.searches, plan)).toMatchObject([
      { name: "Secrets", searches: [{ query: "senior secret title" }, { query: "nursing" }] },
      { name: null, searches: [{ query: "" }, { query: "other" }] },
    ]);
    expect(groupByDirection(perf.searches, null)).toMatchObject([{ name: null, searches: [{}, {}, {}, {}] }]);
  });
});
