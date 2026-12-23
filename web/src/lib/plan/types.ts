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
  ownWords: string;
  notes: string;
  directions: PlanDirection[];
  /** A list so more can be added later; the app uses one for now. */
  locations: PlanLocation[];
  jobTypes: JobType[];
  seniority: PlanSeniority[];
  salaryFloor: PlanSalaryFloor | null;
  languages: string[];
  workAuthorization: string;
  dealbreakers: string[];
  /** Tools or skills to avoid: a job naming one in its title is skipped. */
  avoidSkills: string[];
  blockedCompanies: string[];
  favouriteSkills: string[];
  culture: string[];
  /** Also research each company before scoring. */
  dreamMode: boolean;
  sources: PlanSource[];
  /** Company career pages to check (board names, e.g. "stripe"). */
  companies: string[];
}

export type PlanOrigin = "upgrade" | "setup" | "edit" | "proposal" | "undo";

export const PLAN_LIMITS = {
  directions: 6,
  termsPerDirection: 10,
  listItems: 20,
  ownWords: 1000,
  notes: 1000,
  text: 120,
  term: 80,
} as const;

export function emptyPlan(): SearchPlan {
  return {
    schemaVersion: PLAN_SCHEMA_VERSION,
    ownWords: "",
    notes: "",
    directions: [],
    locations: [],
    jobTypes: [],
    seniority: [],
    salaryFloor: null,
    languages: [],
    workAuthorization: "",
    dealbreakers: [],
    avoidSkills: [],
    blockedCompanies: [],
    favouriteSkills: [],
    culture: [],
    dreamMode: false,
    sources: [],
    companies: [],
  };
}

export const enabledDirections = (plan: SearchPlan): PlanDirection[] =>
  plan.directions.filter((d) => d.enabled && d.terms.length > 0);

export const isSingaporePlan = (plan: Pick<SearchPlan, "locations">): boolean =>
  Boolean(plan.locations[0]?.name.toLowerCase().includes("singapore"));
