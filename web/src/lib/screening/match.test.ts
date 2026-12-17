import { describe, expect, it } from "vitest";
import { rankLibraryMatches, tokenize } from "./match";

const library = [
  { id: "debug", question: "Tell us about a time you troubleshot a hard production issue", notes: "Logs, SQL, found a race" },
  { id: "why-stripe", question: "Why Stripe?" },
  { id: "leave", question: "Why are you leaving your current role?" },
  { id: "salary", question: "What are your salary expectations?" },
];

describe("tokenize", () => {
  it("drops filler words and maps synonyms", () => {
    expect([...tokenize("How did you debug the bug?")]).toEqual(["debug"]);
    expect(tokenize("Why are you interested in us?").has("interest")).toBe(true);
  });

  it("ignores given company names", () => {
    expect(tokenize("Why OpenRouter?", ["OpenRouter"]).size).toBe(1);
  });
});

describe("rankLibraryMatches", () => {
  it("matches a reworded debugging question", () => {
    const m = rankLibraryMatches("Describe how you debugged a difficult incident", library);
    expect(m[0]?.entry.id).toBe("debug");
  });

  it("matches why-company questions across companies when the company names are ignored", () => {
    const m = rankLibraryMatches("Why OpenRouter?", library, { ignoreWords: ["OpenRouter", "Stripe"] });
    expect(m.map((x) => x.entry.id)).toContain("why-stripe");
  });

  it("returns nothing for unrelated questions", () => {
    expect(rankLibraryMatches("What is your favourite programming language?", library)).toEqual([]);
  });

  it("skips excluded entries and respects the limit", () => {
    const m = rankLibraryMatches("salary expectations", library, { excludeIds: ["salary"] });
    expect(m.find((x) => x.entry.id === "salary")).toBeUndefined();
    expect(rankLibraryMatches("debug issue", library, { limit: 1 }).length).toBeLessThanOrEqual(1);
  });
});
