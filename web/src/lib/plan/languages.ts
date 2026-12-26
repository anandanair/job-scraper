import type { Resume } from "@/types";
import type { SearchPlan } from "./types";
import { cleanList } from "./validate";

/** Levels at which someone couldn't do their job in a language yet. */
const TOO_LITTLE = /\b(basic|beginner|elementary|limited|novice|learning|a1|a2)\b/i;

/**
 * The languages someone can work in, as their resume lists them: "English (Native)" is "English".
 * Never guessed from a name or a country.
 */
export function resumeLanguages(resume: Pick<Partial<Resume>, "languages"> | null): string[] {
  const listed = (resume?.languages ?? [])
    .filter((text): text is string => typeof text === "string" && !/^\s*n\/?a\s*$/i.test(text))
    // "English, Malay (Basic)" on one line. A comma inside brackets belongs to the level.
    .flatMap((text) => text.split(/[,;|/]\s*(?![^(]*\))|\s+(?:and|&)\s+(?![^(]*\))/i))
    .filter((text) => !TOO_LITTLE.test(text))
    .map((text) => text.replace(/\(.*$|\s*[:–—].*$|\s+-\s.*$/, ""));
  return cleanList(listed, 10, 40);
}

/** The plan with the languages from the resume, when it has none itself. */
export const withResumeLanguages = (plan: SearchPlan, resume: Partial<Resume> | null): SearchPlan =>
  plan.languages.length ? plan : { ...plan, languages: resumeLanguages(resume) };
