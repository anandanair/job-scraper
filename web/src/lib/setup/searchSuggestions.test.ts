import { describe, expect, it } from "vitest";
import type { Experience } from "@/types";
import {
  buildRuleSuggestions,
  inferSeniority,
  latestExperience,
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
  });
});
