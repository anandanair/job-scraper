import type { JobType, PlanOrigin, PlanSeniority, PlanSourceId, WorkMode } from "./types";

/** The plan's values in the words people see. */
export const WORK_MODE_LABELS: Record<WorkMode, string> = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };

export const JOB_TYPE_LABELS: Record<JobType, string> = {
  full_time: "Full-time",
  contract: "Contract",
  part_time: "Part-time",
  internship: "Internship",
};

export const SENIORITY_LABELS: Record<PlanSeniority, string> = {
  junior: "Junior",
  mid: "Mid-level",
  senior: "Senior",
  lead: "Lead",
  manager: "Manager",
};

export const SOURCE_NAMES: Record<PlanSourceId, string> = {
  linkedin: "LinkedIn",
  careers_future: "MyCareersFuture",
  remote_ok: "RemoteOK",
  ats: "Company career pages",
};

export const ORIGIN_LABELS: Record<PlanOrigin, string> = {
  upgrade: "Made from your old settings",
  setup: "Made during setup",
  interview: "Made from an interview",
  edit: "Your edits",
  proposal: "A change you asked for",
  undo: "Brought back an earlier version",
};

/** The two halves of a match score. */
export const CAN_GET_IT = "Can you get it";
export const WHAT_YOU_WANT = "What you want";
