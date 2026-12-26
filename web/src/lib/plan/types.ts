/**
 * The search plan: what the user wants and how to look for it, as structured values.
 * Everyone has the same fields; the values come from their own words and resume.
 * Searching and scoring both read it. Anything the user didn't state stays empty.
 */
export const PLAN_SCHEMA_VERSION = 1;

export const WORK_MODES = ["remote", "hybrid", "onsite"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const JOB_TYPES = ["full_time", "contract", "part_time", "internship"] as const;
export type JobType = (typeof JOB_TYPES)[number];

export const PLAN_SENIORITIES = ["junior", "mid", "senior", "lead", "manager"] as const;
export type PlanSeniority = (typeof PLAN_SENIORITIES)[number];

export const PLAN_SOURCES = ["linkedin", "careers_future", "remote_ok", "ats"] as const;
export type PlanSourceId = (typeof PLAN_SOURCES)[number];

export type DirectionPriority = "main" | "fine";

export const LIKE_TOPICS = ["skill", "job", "company"] as const;
export type LikeTopic = (typeof LIKE_TOPICS)[number];

export const LIKE_WEIGHTS = ["important", "nice"] as const;
export type LikeWeight = (typeof LIKE_WEIGHTS)[number];

/** Something the user would like in a job. Every posting is checked for it when scoring. */
export interface PlanLike {
  text: string;
  /** skill: used in the work. job: the work itself, the team or the terms. company: the employer. */
  about: LikeTopic;
  weight: LikeWeight;
  /** Worked out from the resume, not said by the user. */
  guessed: boolean;
}

/** One kind of work to look for, with the search words that find it. */
export interface PlanDirection {
  id: string;
  name: string;
  /** main = main goal; fine = fine for now (fewer searches, slightly lower "want" score). */
  priority: DirectionPriority;
  /** AI suggestions the user didn't ask for start switched off. */
  enabled: boolean;
  /** Why the AI suggested it; empty for the user's own directions. */
  reason: string;
  /** Plain search words, best first. The first one is searched on every run. */
  terms: string[];
  /** RemoteOK feed tags. */
  remoteTags: string[];
}

export interface PlanLocation {
  name: string;
  geoId: string;
  workModes: WorkMode[];
}

export interface PlanSalaryFloor {
  amount: number;
  currency: string;
  period: "month" | "year";
}

export interface PlanSource {
  id: PlanSourceId;
  enabled: boolean;
  reason: string;
}

export interface SearchPlan {
  schemaVersion: typeof PLAN_SCHEMA_VERSION;
  /** What the user is looking for, in a few plain sentences. The details below follow it. */
  brief: string;
  directions: PlanDirection[];
  /** A list so more can be added later; the app uses one for now. */
  locations: PlanLocation[];
  jobTypes: JobType[];
  seniority: PlanSeniority[];
  salaryFloor: PlanSalaryFloor | null;
  languages: string[];
  workAuthorization: string;
  dealbreakers: string[];
  /** Kinds of work they don't want, e.g. "Pre-sales". A job that is mainly this scores low. */
  avoidWork: string[];
  /** Tools or skills to avoid: a job naming one in its title is skipped. */
  avoidSkills: string[];
  blockedCompanies: string[];
  likes: PlanLike[];
  /** Also research each company before scoring. */
  dreamMode: boolean;
  sources: PlanSource[];
  /** Company career pages to check (board names, e.g. "stripe"). */
  companies: string[];
}

export type PlanOrigin = "upgrade" | "setup" | "interview" | "edit" | "proposal" | "undo";

export const PLAN_LIMITS = {
  directions: 6,
  termsPerDirection: 10,
  listItems: 20,
  likes: 15,
  brief: 2000,
  /** What a user types to ask for something. */
  request: 1000,
  text: 120,
  term: 80,
} as const;

export function emptyPlan(): SearchPlan {
  return {
    schemaVersion: PLAN_SCHEMA_VERSION,
    brief: "",
    directions: [],
    locations: [],
    jobTypes: [],
    seniority: [],
    salaryFloor: null,
    languages: [],
    workAuthorization: "",
    dealbreakers: [],
    avoidWork: [],
    avoidSkills: [],
    blockedCompanies: [],
    likes: [],
    dreamMode: false,
    sources: [],
    companies: [],
  };
}

export const enabledDirections = (plan: SearchPlan): PlanDirection[] =>
  plan.directions.filter((d) => d.enabled && d.terms.length > 0);

/** The answer to "Permission to work" that rules nothing out, so it isn't checked as a limit. */
export const NO_VISA_NEEDED = "No visa needed";
export const NEEDS_VISA = "Need a visa sponsor";

export const isSingaporePlan = (plan: Pick<SearchPlan, "locations">): boolean =>
  Boolean(plan.locations[0]?.name.toLowerCase().includes("singapore"));
