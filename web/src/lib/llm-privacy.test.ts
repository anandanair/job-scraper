import { describe, expect, it } from "vitest";
import { formatResumeToText } from "./llm";

const resume = {
  name: "Jane Doe",
  email: "jane@doe.com",
  phone: "+65 9123 4567",
  location: "Singapore",
  links: [{ label: "LinkedIn", url: "https://linkedin.com/in/jane" }],
  summary: "Analyst.",
  skills: ["SQL"],
  experience: [],
  education: [],
  projects: [],
  certifications: [],
  languages: [],
};

describe("formatResumeToText privacy", () => {
  it("leaves out email, phone and links by default but keeps name and city", () => {
    const text = formatResumeToText(resume);
    expect(text).toContain("Jane Doe");
    expect(text).toContain("Singapore");
    expect(text).not.toContain("jane@doe.com");
    expect(text).not.toContain("9123");
    expect(text).not.toContain("linkedin.com");
  });

  it("includes contact details only when asked", () => {
    const text = formatResumeToText(resume, { includeContact: true });
    expect(text).toContain("jane@doe.com");
    expect(text).toContain("+65 9123 4567");
  });
});
