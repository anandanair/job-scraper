import type { PlanField } from "./edits";
import type { SearchPlan } from "./types";

/** Every part of the plan the brief talks about, as comparable values. */
const PARTS: Record<PlanField, (plan: SearchPlan) => unknown> = {
  // Search words and switches are how to search, not what the user wants.
  directions: (p) => p.directions.map((d) => [d.name, d.priority]),
  place: (p) => p.locations[0]?.name ?? "",
  workModes: (p) => p.locations[0]?.workModes ?? [],
  jobTypes: (p) => p.jobTypes,
  seniority: (p) => p.seniority,
  salaryFloor: (p) => p.salaryFloor,
  workAuthorization: (p) => p.workAuthorization,
  languages: (p) => p.languages,
  dealbreakers: (p) => p.dealbreakers,
  avoidWork: (p) => p.avoidWork,
  avoidSkills: (p) => p.avoidSkills,
  blockedCompanies: (p) => p.blockedCompanies,
  likes: (p) => p.likes.map((l) => [l.text, l.weight]),
};

export const changedParts = (before: SearchPlan, after: SearchPlan): PlanField[] =>
  (Object.keys(PARTS) as PlanField[]).filter((f) => JSON.stringify(PARTS[f](before)) !== JSON.stringify(PARTS[f](after)));

export const briefChanged = (before: SearchPlan, after: SearchPlan) => before.brief.trim() !== after.brief.trim();

/** The user's edits leave the brief and the details saying different things, so one has to follow. */
export const needsSync = (before: SearchPlan, after: SearchPlan): boolean =>
  Boolean(after.brief.trim()) && (briefChanged(before, after) || changedParts(before, after).length > 0);
