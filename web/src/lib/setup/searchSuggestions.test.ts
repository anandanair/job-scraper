import { describe, expect, it } from "vitest";
import type { Experience } from "@/types";
import {
  buildRuleSuggestions,
  inferSeniority,
  latestExperience,
  normalizeSuggestions,
  suggestSearchesFromResume,
} from "./searchSuggestions";

const exp = (job_title: string, end_date: string | null, extra: Partial<Experience> = {}): Experience => ({
  job_title,
  company: "Acme",
  location: null,
  start_date: "2020",
  end_date,
  description: null,
  ...extra,
});

const resume = {
  location: "Singapore",
  professional_title: "Frontend Engineer",
  summary: "",
  skills: ["React", "TypeScript", "react", "Node.js"],
  experience: [exp("Junior Developer", "2021"), exp("Senior Frontend Engineer", "Present")],
};

describe("latestExperience", () => {
  it("prefers the open-ended role and skips hidden ones", () => {
    expect(latestExperience(resume.experience)?.job_title).toBe("Senior Frontend Engineer");
    expect(latestExperience([exp("Hidden", null, { hidden: true }), exp("Analyst", "2022")])?.job_title).toBe("Analyst");
    expect(latestExperience([])).toBeNull();
  });
});

describe("inferSeniority", () => {
  it("reads common title words", () => {
    expect(inferSeniority("Senior Frontend Engineer")).toBe("senior");
    expect(inferSeniority("Engineering Manager")).toBe("manager");
    expect(inferSeniority("Staff Engineer")).toBe("lead");
    expect(inferSeniority("Graduate Analyst")).toBe("junior");
    expect(inferSeniority("Designer")).toBe("mid");
  });
});

describe("buildRuleSuggestions", () => {
  it("uses latest title, professional title, location and de-duplicated skills", () => {
    const s = buildRuleSuggestions(resume);
    expect(s.queries).toEqual(["Senior Frontend Engineer", "Frontend Engineer"]);
    expect(s.location).toBe("Singapore");
    expect(s.dreamProfile.target_seniorities).toEqual(["senior"]);
    expect(s.dreamProfile.favorite_tech_stack).toEqual(["React", "TypeScript", "Node.js"]);
    expect(s.source).toBe("rules");
  });
});

describe("normalizeSuggestions", () => {
  const fallback = buildRuleSuggestions(resume);

  it("keeps good AI fields, caps at 5 queries and drops invalid seniorities", () => {
    const s = normalizeSuggestions(
      {
        queries: ["Frontend Engineer", "frontend engineer", "React Developer", "UI Engineer", "Web Developer", "Lead Frontend Engineer", "Extra"],
        location: "Somewhere else",
        seniorities: ["senior", "wizard"],
        favorite_tech: ["React"],
      },
      fallback
    );
    expect(s.queries).toHaveLength(5);
    expect(s.queries[0]).toBe("Frontend Engineer");
    expect(s.dreamProfile.target_seniorities).toEqual(["senior"]);
    expect(s.dreamProfile.target_titles).toEqual(s.queries);
    // Location never comes from the AI.
    expect(s.location).toBe("Singapore");
    expect(s.source).toBe("ai");
  });

  it("falls back field by field for junk", () => {
    const s = normalizeSuggestions({ queries: [], location: "N/A", seniorities: "x" }, fallback);
    expect(s.queries).toEqual(fallback.queries);
    expect(s.location).toBe("Singapore");
    expect(s.source).toBe("rules");
    expect(normalizeSuggestions(null, fallback)).toEqual(fallback);
  });
});

describe("suggestSearchesFromResume", () => {
  it("returns the rules fallback when the AI call fails", async () => {
    const s = await suggestSearchesFromResume(resume, async () => {
      throw new Error("quota");
    });
    expect(s.source).toBe("rules");
  });

  it("parses JSON wrapped in text", async () => {
    const s = await suggestSearchesFromResume(resume, async () =>
      'Here you go: {"field":"Web frontend","current_level":"Senior","direction":"UI roles","queries":["UI Engineer"],"seniorities":["mid"],"favorite_tech":[]}'
    );
    // Fewer than 5 from the AI: topped up with the resume's own titles, AI titles first.
    expect(s.queries).toEqual(["UI Engineer", "Senior Frontend Engineer", "Frontend Engineer"]);
    expect(s.readAs).toBe("Web frontend · Senior · UI roles");
    expect(s.location).toBe("Singapore");
  });
});
