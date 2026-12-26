import { resolveGeoLocation } from "@/lib/setup/geoLocations";
import { SOURCE_REASONS } from "./from-settings";
import { isSingaporePlan, PLAN_SOURCES, type PlanSource, type SearchPlan } from "./types";
import { sanitizePlan } from "./validate";

const OFF_REASONS: Partial<Record<PlanSource["id"], string>> = {
  remote_ok: "Only has remote jobs, mostly in tech and online work",
  ats: "Add companies you'd like to work for to use this",
};

/**
 * The job sites for a plan, with why each is on or off. A site the user already has keeps its
 * switch; new ones start on when they suit the plan.
 */
export function planSources(plan: SearchPlan, remoteSiteFits = false): PlanSource[] {
  const suits: Record<PlanSource["id"], boolean> = {
    linkedin: true,
    careers_future: true,
    remote_ok: remoteSiteFits,
    ats: plan.companies.length > 0,
  };
  return PLAN_SOURCES.filter((id) => id !== "careers_future" || isSingaporePlan(plan)).map((id) => {
    const enabled = plan.sources.find((s) => s.id === id)?.enabled ?? suits[id];
    return { id, enabled, reason: (!enabled && OFF_REASONS[id]) || SOURCE_REASONS[id] };
  });
}

/** Cleans a plan from a form or the AI for saving: known place, and only sites that can work there. */
export function preparePlan(raw: unknown): SearchPlan {
  const plan = sanitizePlan(raw);
  plan.locations = plan.locations.map((l) => {
    const place = resolveGeoLocation(l.name, l.geoId);
    return { ...l, name: place.name, geoId: place.geoId };
  });
  plan.sources = planSources(plan);
  return plan;
}
