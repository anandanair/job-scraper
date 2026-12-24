import { expect, it } from "vitest";
import { compareScores, countLikes, evenSample } from "./compare";

it("compares good-match rates and says why jobs dropped out", () => {
  const pair = (oldScore: number, newScore: number, over = {}) => ({ oldScore, newScore, breaksLimit: false, weakPart: false, ...over });
  const result = compareScores([
    pair(80, 75),
    pair(70, 49, { breaksLimit: true, weakPart: true }),
    pair(60, 49, { weakPart: true }),
    pair(55, 45),
    pair(30, 65),
  ]);
  expect(result).toEqual({
    jobs: 5, oldGood: 4, newGood: 2, oldRate: 80, newRate: 40,
    lost: { total: 3, breaksLimit: 1, weakPart: 1, other: 1 },
    gained: 1,
  });
  expect(compareScores([])).toMatchObject({ jobs: 0, oldRate: 0, newRate: 0 });
});

it("counts how often each like was found", () => {
  const like = (name: string, status: "yes" | "no" | "unknown") => ({ like: name, weight: "nice" as const, status, quote: null });
  expect(countLikes([[like("Small team", "yes"), like("Mentoring", "unknown")], [], [like("Small team", "no"), like("Mentoring", "unknown")]])).toEqual([
    { like: "Small team", yes: 1, no: 1, unknown: 0 },
    { like: "Mentoring", yes: 0, no: 0, unknown: 2 },
  ]);
});

it("spreads a sample over the whole list", () => {
  expect(evenSample([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 4)).toEqual([0, 2, 5, 7]);
  expect(evenSample([1, 2], 4)).toEqual([1, 2]);
});
