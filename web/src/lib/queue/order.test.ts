import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { linkedInLimitFor, noteLinkedInPushBack } from "./linkedin-limit";
import { pickNext, type Candidate } from "./next";
import { changeGoal, dailyGoals, goalsLeft } from "./goals";
import { amountDue, LINKEDIN_POSTS } from "./pace";
import { openTestDb } from "./test-db";

describe("the pace", () => {
  /** Posts opened at each hour of a day on which the computer is on at `hours`. */
  const day = (hours: number[], hurry = false) => {
    let done = 0;
    return hours.map((hour) => {
      const now = amountDue({ perDay: 40, done, ...LINKEDIN_POSTS, hour, hurry });
      done += now;
      return now;
    });
  };
  const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

  it("spreads the work over the day when the computer is always on", () => {
    const posts = day(Array.from({ length: 24 }, (_, h) => h));
    expect(Math.max(...posts)).toBe(5);
    expect(sum(posts)).toBe(40);
    expect(posts.filter(Boolean)).toHaveLength(8);
    expect(sum(posts.slice(0, 8))).toBeLessThanOrEqual(25);
  });

  it("does more per visit when the computer was off, and never more than the day's limit", () => {
    expect(day([19, 20, 21, 22, 23])).toEqual([10, 10, 10, 10, 0]);
    expect(day([0, 0, 0, 0, 0, 0], true)).toEqual([10, 10, 10, 10, 0, 0]);
  });

  it("shares the daily goal between the sites", () => {
    expect([...dailyGoals(["linkedin"]).values()]).toEqual([30]);
    expect([...dailyGoals(["linkedin", "careers_future", "remote_ok", "ats"]).values()]).toEqual([8, 8, 7, 7]);
  });

  it("keeps the user's goals, shares the rest, and never passes 30 or goes below 1", () => {
    const all = ["linkedin", "careers_future", "remote_ok", "ats"] as const;
    const goals = (saved: Record<string, unknown>, sites = [...all] as Parameters<typeof dailyGoals>[0]) => [...dailyGoals(sites, saved).values()];
    expect(goals({ goal_linkedin: 15 })).toEqual([15, 5, 5, 5]);
    expect(goals({ goal_linkedin: 4, goal_ats: 2 })).toEqual([4, 12, 12, 2]);
    expect(goals({ goal_linkedin: 30 })).toEqual([27, 1, 1, 1]);
    expect(goals({ goal_linkedin: 5, goal_careers_future: 5, goal_remote_ok: 5, goal_ats: 5 })).toEqual([5, 5, 5, 5]);
    expect(goals({ goal_linkedin: 20, goal_ats: 20 }, ["linkedin", "ats"])).toEqual([15, 15]);
    expect(goals({ goal_linkedin: 0, goal_ats: "x" }, ["linkedin", "ats"])).toEqual([15, 15]);
    expect(goals({ goal_careers_future: 25 }, ["linkedin"])).toEqual([30]); // that site is off
  });

  it("changes one goal without touching the others, and stops where the total is reached", () => {
    const goals = dailyGoals(["linkedin", "careers_future", "ats"]);
    expect([...changeGoal(goals, "linkedin", 20).values()]).toEqual([10, 10, 10]);
    expect([...changeGoal(goals, "linkedin", 0).values()]).toEqual([1, 10, 10]);
    const lower = changeGoal(goals, "linkedin", 3);
    expect([...lower.values()]).toEqual([3, 10, 10]);
    expect(goalsLeft(lower)).toBe(7);
    expect([...changeGoal(lower, "ats", 99).values()]).toEqual([3, 10, 17]);
  });
});

describe("which job is next", () => {
  let n = 0;
  const job = (title_score: number | null, more: Partial<Candidate> = {}): Candidate => ({
    id: `job-${++n}`, title_score, direction: "ward", place_fit: 1, posted_at: "2026-12-20T00:00:00Z", found_at: "2026-12-20T00:00:00Z", ...more,
  });
  const base = { reads: new Map<string | null, number>(), priorities: new Map([["ward", "main"], ["clinic", "fine"]] as const), goalReached: false, random: () => 0.99 };

  it("is the best title, and the newer one when titles are about equal", () => {
    const newer = job(0.88, { posted_at: "2026-12-26T00:00:00Z" });
    expect(pickNext([job(0.5), job(0.89), newer], base)?.job).toBe(newer);
    expect(pickNext([], base)).toBeNull();
  });

  it("shares turns 3 to 1 between a main goal and one that's fine for now", () => {
    const left = [...Array.from({ length: 20 }, () => job(0.6)), ...Array.from({ length: 20 }, () => job(0.95, { direction: "clinic" }))];
    const reads = new Map<string | null, number>();
    for (let i = 0; i < 16; i++) {
      const { job: next } = pickNext(left, { ...base, reads })!;
      left.splice(left.indexOf(next), 1);
      reads.set(next.direction, (reads.get(next.direction) ?? 0) + 1);
    }
    expect(Object.fromEntries(reads)).toEqual({ ward: 12, clinic: 4 });
  });

  it("gives no turn to a weak title", () => {
    const strong = job(0.9, { direction: "clinic" });
    expect(pickNext([job(0.2), strong], { ...base, reads: new Map([["clinic", 30]]) })?.job).toBe(strong);
  });

  it("is a low title once in a while, marked as such", () => {
    const low = job(0.1);
    expect(pickNext([job(0.9), low], { ...base, random: () => 0.05 })).toEqual({ job: low, randomPick: true });
  });

  it("is only a strong title after the goal", () => {
    const strong = job(0.8);
    expect(pickNext([job(0.6), strong], { ...base, goalReached: true, random: () => 0 })).toEqual({ job: strong, randomPick: false });
    expect(pickNext([job(0.6)], { ...base, goalReached: true })).toBeNull();
  });

  it("is never in the wrong place, and in an unclear one only after other promising titles", () => {
    const [wrong, unclear, clear, weak] = [job(0.99, { place_fit: 0.1 }), job(0.9, { place_fit: 0.5, direction: "clinic" }), job(0.5), job(0.2)];
    expect(pickNext([wrong, unclear, clear, weak], { ...base, reads: new Map([["ward", 30]]) })?.job).toBe(clear);
    expect(pickNext([wrong, unclear, weak], base)?.job).toBe(unclear);
    for (const random of [0, 0.05, 0.99]) expect(pickNext([wrong], { ...base, random: () => random })).toBeNull();
  });
});

describe("LinkedIn's daily limit", () => {
  let db: PGlite;
  let supabase: SupabaseClient;
  beforeAll(async () => void ({ db, supabase } = await openTestDb()), 60_000);
  afterAll(() => db.close());

  it("halves the day after LinkedIn pushed back, then grows again", async () => {
    expect(await linkedInLimitFor(supabase, "2026-12-01")).toBe(40);
    await noteLinkedInPushBack(supabase);
    expect(await linkedInLimitFor(supabase, "2026-12-01")).toBe(40);
    expect(await linkedInLimitFor(supabase, "2026-12-02")).toBe(20);
    await noteLinkedInPushBack(supabase);
    expect(await linkedInLimitFor(supabase, "2026-12-05")).toBe(10);
    await noteLinkedInPushBack(supabase);
    const next = [];
    for (const day of [6, 7, 8, 9, 10]) next.push(await linkedInLimitFor(supabase, `2026-12-${String(day).padStart(2, "0")}`));
    expect(next).toEqual([10, 20, 30, 40, 40]);
  });
});
