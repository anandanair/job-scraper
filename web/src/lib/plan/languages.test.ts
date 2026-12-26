import { expect, it } from "vitest";
import { resumeLanguages, withResumeLanguages } from "./languages";
import { emptyPlan } from "./types";

const from = (...languages: string[]) => resumeLanguages({ languages });

it("takes the names of the languages from a resume", () => {
  expect(from("English (Native)", "Mandarin - Professional", "Malay: fluent", "english")).toEqual(["English", "Mandarin", "Malay"]);
  expect(from("English (Native, C2), Bahasa Indonesia; Tamil and Hindi")).toEqual(["English", "Bahasa Indonesia", "Tamil", "Hindi"]);
});

it("leaves out languages someone can't work in yet", () => {
  expect(from("English", "French (Basic)", "German A2", "Thai (Limited Working Proficiency)", "N/A")).toEqual(["English"]);
});

it("says nothing when the resume doesn't", () => {
  expect(resumeLanguages(null)).toEqual([]);
  expect(resumeLanguages({})).toEqual([]);
});

it("never changes languages the plan has already", () => {
  const plan = { ...emptyPlan(), languages: ["Tamil"] };
  expect(withResumeLanguages(plan, { languages: ["English"] })).toBe(plan);
  expect(withResumeLanguages(emptyPlan(), { languages: ["English"] }).languages).toEqual(["English"]);
});
