import { describe, expect, it } from "vitest";
import {
  buildScreeningAnswerPrompt,
  cleanAnswer,
  detectCharLimit,
  fitToLimit,
  type ScreeningPromptInput,
} from "./answer";

const base: ScreeningPromptInput = {
  candidateName: "Sam",
  resume: {
    professional_title: "Support Engineer",
    summary: "Tier-3 support",
    skills: ["SQL"],
    experience: [],
    projects: [],
  },
  job: { job_title: "Support Engineer", company: "Acme", description: "Help developers" },
  question: "Why Acme?",
};

describe("detectCharLimit", () => {
  it.each([
    ["Why us? (max 500 characters)", 500],
    ["Describe a bug. 1,000 character limit", 1000],
    ["Up to 300 chars please", 300],
    ["Character limit: 750", 750],
    ["Tell us about yourself (250-character max)", 250],
  ])("finds the limit in %s", (q, n) => {
    expect(detectCharLimit(q)).toBe(n);
  });

  it("returns null when no limit is stated", () => {
    expect(detectCharLimit("Why are you interested in Acme? Please be specific.")).toBeNull();
    expect(detectCharLimit("Answer in 200 words")).toBeNull();
  });
});

describe("cleanAnswer", () => {
  it("removes preambles and wrapping quotes", () => {
    expect(cleanAnswer('Here is your answer: "I like it."')).toBe("I like it.");
  });

  it("swaps em dashes for commas or full stops", () => {
    expect(cleanAnswer("I debug APIs — and I enjoy it.")).toBe("I debug APIs, and I enjoy it.");
    expect(cleanAnswer("I debug APIs — I enjoy it.")).toBe("I debug APIs. I enjoy it.");
    expect(cleanAnswer("I debug APIs—and I enjoy it.")).toBe("I debug APIs, and I enjoy it.");
  });

  it("keeps en dashes in ranges", () => {
    expect(cleanAnswer("From 2019–2023 I led support.")).toBe("From 2019–2023 I led support.");
  });
});

describe("fitToLimit", () => {
  it("leaves short text alone", () => {
    expect(fitToLimit("Short.", 100)).toBe("Short.");
    expect(fitToLimit("No limit at all.")).toBe("No limit at all.");
  });

  it("cuts at the last full sentence", () => {
    const text = "First sentence here. Second sentence is longer and goes past the limit.";
    expect(fitToLimit(text, 40)).toBe("First sentence here.");
  });

  it("never exceeds the limit", () => {
    const text = "word ".repeat(100);
    expect(fitToLimit(text, 50).length).toBeLessThanOrEqual(50);
  });
});

describe("buildScreeningAnswerPrompt", () => {
  it("makes the candidate's notes the backbone when given", () => {
    const p = buildScreeningAnswerPrompt({ ...base, notes: "I like their incident posts" });
    expect(p).toContain("<candidate_notes>");
    expect(p).toContain("I like their incident posts");
    expect(p).toContain("backbone of the answer");
  });

  it("works from the resume when there are no notes", () => {
    const p = buildScreeningAnswerPrompt(base);
    expect(p).not.toContain("<candidate_notes>");
    expect(p).toContain("one or two strongest");
  });

  it("uses the character limit when given", () => {
    expect(buildScreeningAnswerPrompt({ ...base, maxLength: 500 })).toContain("Hard limit: 500 characters");
    expect(buildScreeningAnswerPrompt(base)).toContain("80–130 words");
  });

  it("lists only filled-in facts", () => {
    const p = buildScreeningAnswerPrompt({ ...base, facts: { notice_period: "4 weeks", salary_expectation: " " } });
    expect(p).toContain("Notice period: 4 weeks");
    expect(p).not.toContain("Salary expectation");
  });

  it("switches to revision mode with a current answer", () => {
    const p = buildScreeningAnswerPrompt({ ...base, currentAnswer: "Old answer.", instruction: "Shorter" });
    expect(p).toContain("<current_answer>");
    expect(p).toContain("Revise <current_answer>");
    expect(p).toContain("Shorter");
  });

  it("includes saved answers from the library", () => {
    const p = buildScreeningAnswerPrompt({
      ...base,
      library: [{ question: "How do you debug?", notes: "Logs first", answer: "I start with the logs." }],
    });
    expect(p).toContain("<saved_answers_from_earlier_applications>");
    expect(p).toContain("I start with the logs.");
  });
});
