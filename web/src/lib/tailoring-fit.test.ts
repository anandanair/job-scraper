import { describe, expect, it } from "vitest";
import type { Job, Resume } from "@/types";
import { jobKeywords, keywordCoverage, leftOutFromMaster, targetPagesFor } from "./tailoring-fit";

const resume = (r: Partial<Resume>) => r as Resume;

describe("tailoring fit helpers", () => {
  it("merges job keywords without duplicates", () => {
    const job = {
      score_breakdown: { matched_skills: ["SQL", "React"], skill_gaps: ["Kubernetes", "sql"] },
    } as unknown as Job;
    const draft = resume({ curation_plan: { verified_bridge_keywords: ["Docker", " "] } as never });
    expect(jobKeywords(job, draft)).toEqual(["SQL", "React", "Kubernetes", "Docker"]);
  });

  it("checks keywords only against visible content", () => {
    const draft = resume({
      summary: "Wrote SQL daily",
      skills: ["React"],
      experience: [{ company: "A", job_title: "B", description: "Kubernetes", hidden: true } as never],
    });
    expect(keywordCoverage(draft, ["SQL", "React", "Kubernetes"])).toEqual({
      included: ["SQL", "React"],
      missing: ["Kubernetes"],
    });
  });

  it("finds items left out from the main resume", () => {
    const master = resume({
      experience: [
        { company: "Acme", job_title: "Dev" },
        { company: "Beta", job_title: "Lead" },
      ] as never,
      projects: [{ name: "Tool" }, { name: "App" }] as never,
      custom_sections: [{ id: "c1", title: "Awards" }] as never,
    });
    const draft = resume({
      experience: [{ company: " acme ", job_title: "DEV" }] as never,
      projects: [{ name: "tool" }] as never,
    });
    const left = leftOutFromMaster(draft, master);
    expect(left.experience.map((e) => e.company)).toEqual(["Beta"]);
    expect(left.projects.map((p) => p.name)).toEqual(["App"]);
    expect(left.custom.map((c) => c.id)).toEqual(["c1"]);
    expect(leftOutFromMaster(draft, null).experience).toEqual([]);
  });

  it("maps length settings to a page target", () => {
    expect(targetPagesFor("1_page")).toBe(1);
    expect(targetPagesFor("2_page")).toBe(2);
    expect(targetPagesFor("auto")).toBe(2);
  });
});
