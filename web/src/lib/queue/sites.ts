import type { PlanSourceId } from "@/lib/plan/types";
import type { QueueSource } from "./types";

/** The queue's sources behind each job site of the plan. Company pages can be on any of three. */
export const SITE_SOURCES: Record<PlanSourceId, QueueSource[]> = {
  linkedin: ["linkedin"],
  careers_future: ["careers_future"],
  remote_ok: ["remote_ok"],
  ats: ["greenhouse", "lever", "ashby"],
};

export const siteOf = (source: QueueSource): PlanSourceId =>
  source === "linkedin" || source === "careers_future" || source === "remote_ok" ? source : "ats";
