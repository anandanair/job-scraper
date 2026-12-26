import { formatResumeToText } from "@/lib/llm";
import { enabledDirections, NO_VISA_NEEDED, type PlanSeniority, type SearchPlan, type WorkMode } from "@/lib/plan/types";
import { parseFuzzyYear } from "@/lib/resume-tailor-guardrails";
import type { Experience, Resume } from "@/types";

/**
 * The short text about the person that goes to the sorter. A short profile sorted better than the
 * whole resume, for a quarter of the tokens (docs/phase-2-job-queue.md, step 0).
 *
 * It must never hold their name, email, phone, address or links. Those fields aren't read here,
 * and free text is cleaned of them.
 */

const MAX_TITLES = 8;
const MAX_SKILLS = 40;
const NOT_A_JOB = /\b(career break|sabbatical|gap year|(parental|maternity|paternity) leave)\b/i;

const LEVELS: Record<PlanSeniority, string> = { junior: "junior", mid: "mid", senior: "senior", lead: "lead", manager: "manager" };

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type PrivateFields = Partial<Pick<Resume, "name" | "email" | "phone" | "location" | "links">>;

const strings = (value: unknown): string[] =>
  typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];

/** Exact texts that may never be sent. Single words are left alone: a surname can also be a job, such as Baker. */
function privateTexts(resume: PrivateFields): string[] {
  const words = (resume.name ?? "").trim().split(/\s+/).filter(Boolean);
  const names = words.length > 1 ? [words.join(" "), `${words.at(-1)} ${words.slice(0, -1).join(" ")}`, `${words[0]} ${words.at(-1)}`] : [];
  const links = strings(resume.links).filter((l) => /[./@]/.test(l) && l.length > 5).flatMap((l) => [l, l.replace(/^https?:\/\/(www\.)?/i, "")]);
  const address = /\d/.test(resume.location ?? "") ? [resume.location!] : []; // a street, not just a city
  return [...names, resume.email ?? "", ...links, ...address].map((t) => t.trim()).filter((t) => t.length > 3);
}

const digits = (text: string) => text.replace(/\D/g, "");
/** Runs of digits with only phone-like characters between them. */
const NUMBERS = /\+?\d[\d\s().-]{6,}\d/g;

const isPhone = (found: string, phone: string) => digits(found).length >= 9 || (phone.length >= 7 && digits(found).endsWith(phone.slice(-7)));

const matcher = (text: string) => new RegExp(text.split(/[\s,]+/).map(escape).join("[\\s,]+"), "gi");

/** Takes private details out of a line of free text. */
function clean(text: string, resume: PrivateFields): string {
  let out = text.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, " ").replace(/(https?:\/\/|www\.)\S+/gi, " ");
  for (const secret of privateTexts(resume)) out = out.replace(matcher(secret), " ");
  const phone = digits(resume.phone ?? "");
  return out.replace(NUMBERS, (n) => (isPhone(n, phone) ? " " : n)).replace(/\s+/g, " ").trim();
}

/** Stops when a private detail is in the text after all. Only for text about the person, not for job posts. */
export function assertNoPrivateDetails(text: string, resume: PrivateFields): void {
  const phone = digits(resume.phone ?? "");
  const found =
    /[\w.+-]+@[\w-]+\.\w+/.test(text) ||
    privateTexts(resume).some((secret) => matcher(secret).test(text)) ||
    (phone.length >= 7 && (text.match(NUMBERS) ?? []).some((n) => isPhone(n, phone)));
  if (found) throw new Error("A private detail was about to be sent to the AI, so nothing was sent.");
}

/** Years of work, counting jobs held at the same time once. */
export function yearsOfWork(experience: Partial<Experience>[]): number {
  const spans = experience
    .map((e) => [parseFuzzyYear(e.start_date), parseFuzzyYear(e.end_date || "Present")] as const)
    .filter((s): s is readonly [number, number] => s[0] !== null && s[1] !== null && s[1] >= s[0])
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let until = -Infinity;
  for (const [start, end] of spans) {
    total += Math.max(0, end - Math.max(start, until));
    until = Math.max(until, end);
  }
  return total;
}

function yearsText(years: number): string {
  if (years <= 0) return "";
  return years < 1 ? "less than a year in total" : `about ${Math.round(years)} ${Math.round(years) === 1 ? "year" : "years"} in total`;
}

/** The profile the sorter compares jobs with. */
export function personText(resume: Partial<Resume> | null, plan: SearchPlan): string {
  const own = resume ?? {};
  const jobs = (own.experience ?? []).filter((e) => e && !e.hidden && e.job_title && !NOT_A_JOB.test(e.job_title));
  const certificates = (own.certifications ?? []).filter((c) => c && !c.hidden && c.name).map((c) => c.name);
  const line = (label: string, value: string) => (value ? `${label}: ${value}` : "");
  const list = (items: string[], join = ", ") => items.map((i) => clean(i, own)).filter(Boolean).join(join);

  const text = [
    "PERSON",
    line("Past job titles, newest first", list(jobs.slice(0, MAX_TITLES).map((e) => e.job_title), "; ")),
    line("Experience", yearsText(yearsOfWork(jobs))),
    line("Skills", list((own.skills ?? []).slice(0, MAX_SKILLS))),
    line("Certificates and licences", list(certificates.slice(0, MAX_TITLES))),
    line("Languages", list(plan.languages.length ? plan.languages : own.languages ?? [])),
    "",
    "WORK THEY WANT",
    ...enabledDirections(plan).map((d) => `- ${list([d.name])} (${d.priority === "main" ? "main goal" : "fine for now"}): ${list(d.terms)}`),
    line("Level", plan.seniority.map((s) => LEVELS[s]).join(", ")),
    line("Not wanted", list(plan.avoidWork)),
  ]
    .filter((l, i, all) => l || (i > 0 && all[i - 1] !== ""))
    .join("\n");
  assertNoPrivateDetails(text, own);
  return text;
}

/** Several lines of text about the person without their private details. Checked before it is returned. */
export function withoutPrivateDetails(text: string, resume: Partial<Resume> | null): string {
  const own = resume ?? {};
  const cleaned = text
    .split("\n")
    .map((line) => `${/^\s*/.exec(line)![0]}${clean(line, own)}`.trimEnd())
    .join("\n");
  assertNoPrivateDetails(cleaned, own);
  return cleaned;
}

/** The resume the main AI explains jobs with: employers, dates, education and projects, but not who they are or how to reach them. */
export function profileText(resume: Partial<Resume>): string {
  const work = {
    ...resume,
    name: "",
    location: "",
    links: undefined,
    header_note: "",
    projects: (resume.projects ?? []).map((project) => ({ ...project, url: "" })),
  };
  return withoutPrivateDetails(formatResumeToText(work).replace(/^Name:.*\n/, ""), resume);
}

const WORK_MODES: Record<WorkMode, string> = {
  remote: "working from home",
  hybrid: "partly at home, partly at the workplace",
  onsite: "at the workplace",
};

/** Where the person wants to work, for the question about places. From the plan only, never their own address. */
export function whereText(resume: Partial<Resume> | null, plan: SearchPlan): string {
  const own = resume ?? {};
  const text = [
    "WHERE THIS PERSON WANTS TO WORK",
    ...plan.locations.map((l) => `- ${clean(l.name, own)}${l.workModes.length ? `: ${l.workModes.map((m) => WORK_MODES[m]).join(", or ")}` : ""}`),
    ...(plan.workAuthorization && plan.workAuthorization !== NO_VISA_NEEDED ? [`Permission to work: ${clean(plan.workAuthorization, own)}`] : []),
  ].join("\n");
  assertNoPrivateDetails(text, own);
  return text;
}
