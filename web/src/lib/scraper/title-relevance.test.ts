import { describe, expect, it } from "vitest";
import { hasWordBoundaryMatch, scoreCandidatesDeterministically } from "./title-relevance";

const candidate = (job_title: string, matchedQueries: string[]) => ({
  job_id: job_title,
  job_title,
  company: "Acme",
  matchedQueries,
  bestQueryIndex: 0,
  bestSearchRank: 0,
});

describe("hasWordBoundaryMatch", () => {
  it("matches whole words and symbol tokens only", () => {
    expect(hasWordBoundaryMatch("maintenance engineer", "ai")).toBe(false);
    expect(hasWordBoundaryMatch("google cloud engineer", "go")).toBe(false);
    expect(hasWordBoundaryMatch("senior ai engineer", "ai")).toBe(true);
    expect(hasWordBoundaryMatch("c++ developer", "c++")).toBe(true);
  });
});

describe("scoreCandidatesDeterministically", () => {
  const score = (title: string, query: string) =>
    scoreCandidatesDeterministically([candidate(title, [query])], { queries: [query], strictness: "strict" })[0];

  it.each(["Maintenance Engineer", "Retail Operations Engineer", "Supply Chain Engineer", "Training Engineer"])(
    "does not let 'AI Engineer' approve %s (regression: substring match)",
    (title) => {
      expect(score(title, "AI Engineer").passed).toBe(false);
    }
  );

  it("still approves genuinely aligned titles", () => {
    expect(score("Senior AI Engineer", "AI Engineer").passed).toBe(true);
    expect(score("Machine Learning Engineer", "ML Engineer").passed).toBe(true);
  });
});
