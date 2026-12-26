import { describe, expect, it } from "vitest";
import { lookbackFor, pickTerms, SEARCHES_PER_RUN, type TermRuns, wordsDueToday } from "./rotation";
import { planTerms } from "./to-profile";
import { sanitizePlan } from "./validate";

const words = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
const plan = sanitizePlan({
  directions: [
    { name: "Later", priority: "fine", terms: words("f", 6) },
    { name: "Goal", priority: "main", terms: words("m", 10) },
    { name: "Off", enabled: false, terms: ["x"] },
  ],
});

describe("pickTerms", () => {
  it("gives main goals three searches for each one that is fine for now, main first", () => {
    const picks = pickTerms(plan, new Map());
    expect(picks).toEqual(["m1", "m2", "m3", "m4", "m5", "m6", "f1", "f2"]);
  });

  it("runs each first word every time and works through the rest", () => {
    const runs: TermRuns = new Map();
    const seen = new Set<string>();
    for (let day = 1; day <= 5; day++) {
      const picks = pickTerms(plan, runs);
      expect(picks).toHaveLength(SEARCHES_PER_RUN);
      expect(picks[0]).toBe("m1");
      expect(picks).toContain("f1");
      for (const t of picks) {
        seen.add(t);
        runs.set(t, day);
      }
    }
    expect([...seen].sort()).toEqual([...planTerms(plan)].sort());
  });

  it("gives every direction at least one search and never repeats a shared word", () => {
    const many = sanitizePlan({
      directions: [
        ...words("main", 3).map((n) => ({ name: n, priority: "main", terms: [n, "shared", ...words(`${n}-`, 5)] })),
        { name: "fine", priority: "fine", terms: ["Shared", "fine"] },
      ],
    });
    const picks = pickTerms(many, new Map());
    expect(picks).toHaveLength(8);
    expect(picks.slice(0, 3)).toEqual(["main1", "main2", "main3"]);
    expect(picks).toContain("fine");
    expect(new Set(picks.map((p) => p.toLowerCase())).size).toBe(8);
  });

  it("uses fewer searches when there are fewer words", () => {
    expect(pickTerms(sanitizePlan({ directions: [{ name: "a", terms: ["a", "b"] }] }), new Map())).toEqual(["a", "b"]);
    expect(pickTerms(sanitizePlan({}), new Map())).toEqual([]);
  });
});

describe("lookbackFor", () => {
  const now = Date.parse("2027-01-10T12:00:00Z");
  const hoursAgo = (h: number) => now - h * 3_600_000;

  it("keeps the daily window for a word that ran within a day", () => {
    expect(lookbackFor("r86400", hoursAgo(24), now)).toBe("r86400");
  });
  it("reaches back past the last run, up to a week", () => {
    expect(lookbackFor("r86400", hoursAgo(72), now)).toBe(`r${78 * 3600}`);
    expect(lookbackFor("r86400", hoursAgo(24 * 30), now)).toBe("r604800");
    expect(lookbackFor("r86400", undefined, now)).toBe("r604800");
  });
  it("never narrows a wider setting or changes any time", () => {
    expect(lookbackFor("r2592000", undefined, now)).toBe("r2592000");
    expect(lookbackFor("", undefined, now)).toBe("");
  });
});

describe("wordsDueToday", () => {
  const midnight = Date.parse("2026-12-27T00:00:00Z");
  const yesterday = midnight - 5 * 3_600_000;

  it("keeps the day's choice the same between visits", () => {
    const runs: TermRuns = new Map(planTerms(plan).map((t, i) => [t.toLowerCase(), yesterday - i * 3_600_000]));
    const today = pickTerms(plan, runs, 3);
    const ran: string[] = [];
    for (let visit = 1; visit <= 3; visit++) {
      const { due, ran: count } = wordsDueToday(plan, runs, midnight, 3);
      expect(count).toBe(ran.length);
      ran.push(due[0]);
      runs.set(due[0].toLowerCase(), midnight + visit * 3_600_000);
    }
    expect([...ran].sort()).toEqual([...today].sort());
    expect(wordsDueToday(plan, runs, midnight, 3).due).toEqual([]);
  });
});
