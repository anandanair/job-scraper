import { describe, expect, it } from "vitest";
import { emptyPlan } from "@/lib/plan/types";
import { buildShareText, groupByDirection, isWeakSearch, readSearchPerformance, shareIssueUrl } from "./performance";

const raw = {
  searches: [
    { source: "linkedin", query: "Senior Secret Title", seen: 40, saved: 10, skipped: 30, scored: 8, good: 0, great: 0, passed: 2, rescued: 0 },
    { source: "greenhouse", query: "", seen: "12", saved: 4, skipped: 8, scored: 4, good: 3, great: 1, passed: 0, rescued: 1 },
  ],
  totals: { listings: 52, jobs: 14, scored: 12, good: 3, great: 1 },
  checks: { checked: 5, rescued: 1, manual_checked: 2, manual_rescued: 0 },
};

describe("search performance", () => {
  it("parses counts, labels and good rates", () => {
    const perf = readSearchPerformance(raw, 30);
    expect(perf.searches[0]).toMatchObject({ sourceLabel: "LinkedIn", goodRate: 0 });
    expect(perf.searches[1]).toMatchObject({ seen: 12, goodRate: 75 });
    expect(perf.checks).toEqual({ checked: 5, rescued: 1, manualChecked: 2, manualRescued: 0 });
    expect(isWeakSearch(perf.searches[0])).toBe(true);
    expect(isWeakSearch(perf.searches[1])).toBe(false);
  });

  it("handles an empty or missing result", () => {
    expect(readSearchPerformance(null, 30)).toMatchObject({ searches: [], totals: { listings: 0 } });
  });

  it("shares counts without search terms", () => {
    const text = buildShareText(readSearchPerformance(raw, 30));
    expect(text).not.toContain("Secret");
    expect(text).toContain("| Search 1 | LinkedIn | 40 |");
    expect(text).toContain("| No search term | Greenhouse |");
    expect(shareIssueUrl(text)).toMatch(/\/issues\/new\?title=/);
  });

  it("groups searches under the plan's directions, with the rest last", () => {
    const { searches } = readSearchPerformance(raw, 30);
    const direction = { id: "d", name: "Secrets", priority: "main" as const, enabled: true, reason: "", terms: ["senior secret title"], remoteTags: [] };
    const plan = { ...emptyPlan(), directions: [{ ...direction, id: "unused", name: "Unused", terms: ["other"] }, direction] };
    expect(groupByDirection(searches, plan)).toMatchObject([
      { name: "Secrets", searches: [{ query: "Senior Secret Title" }] },
      { name: null, searches: [{ query: "" }] },
    ]);
    expect(groupByDirection(searches, null)).toMatchObject([{ name: null, searches: [{}, {}] }]);
  });
});
