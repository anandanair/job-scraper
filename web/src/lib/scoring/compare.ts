import { GOOD_MATCH } from "@/lib/scoring";
import type { JobLikeCheck } from "@/types";

/** One job scored before and after a change to the scoring rules. */
export interface ScorePair {
  oldScore: number;
  newScore: number;
  breaksLimit: boolean;
  /** One of the two halves is too low for a good match. */
  weakPart: boolean;
}

export interface ScoreComparison {
  jobs: number;
  oldGood: number;
  newGood: number;
  oldRate: number;
  newRate: number;
  /** Good before, not any more: split by why. */
  lost: { total: number; breaksLimit: number; weakPart: number; other: number };
  gained: number;
}

/** Good-match rates under the old and new rules, and why jobs stopped being good matches. */
export function compareScores(pairs: ScorePair[]): ScoreComparison {
  const isGood = (score: number) => score >= GOOD_MATCH;
  const rate = (n: number) => (pairs.length ? Math.round((n / pairs.length) * 100) : 0);
  const oldGood = pairs.filter((p) => isGood(p.oldScore)).length;
  const newGood = pairs.filter((p) => isGood(p.newScore)).length;
  const lost = pairs.filter((p) => isGood(p.oldScore) && !isGood(p.newScore));
  const breaksLimit = lost.filter((p) => p.breaksLimit).length;
  const weakPart = lost.filter((p) => !p.breaksLimit && p.weakPart).length;
  return {
    jobs: pairs.length,
    oldGood,
    newGood,
    oldRate: rate(oldGood),
    newRate: rate(newGood),
    lost: { total: lost.length, breaksLimit, weakPart, other: lost.length - breaksLimit - weakPart },
    gained: pairs.filter((p) => !isGood(p.oldScore) && isGood(p.newScore)).length,
  };
}

export interface LikeCount {
  like: string;
  yes: number;
  no: number;
  unknown: number;
}

/** How often each like was found, missing or not mentioned. Mostly "not mentioned" means it can't tell jobs apart. */
export function countLikes(jobs: JobLikeCheck[][]): LikeCount[] {
  const counts = new Map<string, LikeCount>();
  for (const { like, status } of jobs.flat()) {
    const c = counts.get(like) ?? { like, yes: 0, no: 0, unknown: 0 };
    c[status]++;
    counts.set(like, c);
  }
  return [...counts.values()];
}

/** `count` items spread evenly over a list, so a sample covers the whole period. */
export function evenSample<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  return Array.from({ length: count }, (_, i) => items[Math.floor((i * items.length) / count)]);
}
