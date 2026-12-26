import type { JobType, PlanSalaryFloor, SearchPlan, WorkMode } from "../types";

/** The facts everyone is asked for on one screen. The AI reads them but can't change them. */
export interface PlanBasics {
  place: { name: string; geoId: string } | null;
  workModes: WorkMode[];
  jobTypes: JobType[];
  salaryFloor: PlanSalaryFloor | null;
  workAuthorization: string;
  /** Languages they can work in. */
  languages: string[];
}

export interface InterviewQuestion {
  /** One sentence about the answer before this question. May be empty. */
  reaction: string;
  text: string;
  /** Why it's asked, or what an option means. May be empty. */
  help: string;
  /** More than one option can be chosen. */
  multiple: boolean;
  /** Empty for a question that is only answered in the user's own words. */
  options: string[];
}

export interface InterviewAnswer {
  choices: string[];
  /** The user's own words, next to or instead of the options. */
  text: string;
  /** "No preference": it can't be the source of anything in the plan. */
  skipped: boolean;
}

/** A question with its answer, or something the user said by themselves (no question). */
export interface InterviewTurn {
  question: InterviewQuestion | null;
  answer: InterviewAnswer | null;
}

/** What the AI understood, for the user to check before the plan is made. */
export interface InterviewRecap {
  brief: string;
  /** Subjects that weren't talked about. */
  missing: string[];
  /** Answers that don't agree with the basics, each as one sentence. */
  clashes: string[];
  /** What the employer is like matters to them, and job posts rarely say it. */
  companyMatters: boolean;
}

/** full: a plan from the start. change: something different in the plan there is. */
export type InterviewKind = "full" | "change";

/** What the AI should do next: decide by itself, ask something, or stop and sum up. */
export type NextStep = "any" | "question" | "recap";

export interface Interview {
  id: string;
  kind: InterviewKind;
  /** Grows with every change, so an old tab can't answer a question that is no longer there. */
  revision: number;
  basics: PlanBasics;
  turns: InterviewTurn[];
  recap: InterviewRecap | null;
  nextStep: NextStep;
}

/** question: the last turn waits for an answer. waiting: it's the AI's turn. recap: the user checks it. */
export type InterviewStage = "question" | "waiting" | "recap";

export const interviewStage = (i: Pick<Interview, "turns" | "recap">): InterviewStage => {
  if (i.recap) return "recap";
  const last = i.turns.at(-1);
  return last?.question && !last.answer ? "question" : "waiting";
};

/** `resumeLanguages` fill in for a plan that has none yet. */
export const basicsFromPlan = (plan: SearchPlan, resumeLanguages: string[] = []): PlanBasics => ({
  place: plan.locations[0] ? { name: plan.locations[0].name, geoId: plan.locations[0].geoId } : null,
  workModes: plan.locations[0]?.workModes ?? [],
  jobTypes: plan.jobTypes,
  salaryFloor: plan.salaryFloor,
  workAuthorization: plan.workAuthorization,
  languages: plan.languages.length ? plan.languages : resumeLanguages,
});

/** The plan with the basics exactly as the user gave them. */
export const withBasics = (plan: SearchPlan, basics: PlanBasics): SearchPlan => ({
  ...plan,
  locations: basics.place ? [{ ...basics.place, workModes: basics.workModes }] : [],
  jobTypes: basics.jobTypes,
  salaryFloor: basics.salaryFloor,
  workAuthorization: basics.workAuthorization,
  languages: basics.languages,
});
