import type { AppSettings, DreamJobProfile } from "@/types";
import { resolveGeoLocation } from "@/lib/setup/geoLocations";
import { cleanTerms, sanitizePlan } from "./validate";
import { emptyPlan, JOB_TYPES, PLAN_LIMITS, PLAN_SOURCES, type JobType, type PlanSourceId, type SearchPlan, type WorkMode } from "./types";

/** LinkedIn's filter codes, which the old settings stored. */
export const WORK_MODE_CODES: Record<WorkMode, string> = { onsite: "1", remote: "2", hybrid: "3" };
export const JOB_TYPE_CODES: Record<JobType, string> = { full_time: "F", contract: "C", part_time: "P", internship: "I" };

const CAREERS_FUTURE_TYPES: Record<JobType, string[]> = {
  full_time: ["Full Time", "Permanent"],
  contract: ["Contract", "Temporary"],
  part_time: ["Part Time"],
  internship: ["Internship/Attachment"],
};

/** MyCareersFuture's names for the chosen job types; none when all or nothing is chosen. */
export const careersFutureEmploymentTypes = (types: JobType[]): string[] =>
  types.length === JOB_TYPES.length ? [] : types.flatMap((t) => CAREERS_FUTURE_TYPES[t]);

export const SOURCE_REASONS: Record<PlanSourceId, string> = {
  linkedin: "The largest choice of jobs in most places",
  careers_future: "Singapore's national job site",
  remote_ok: "Remote jobs from around the world",
  ats: "Jobs straight from companies you follow",
};

/** Short, plain names for the old culture checklist ids. */
const CULTURE_NAMES: Record<string, string> = {
  health_family: "Healthcare and family coverage",
  home_office_perks: "Home office budget",
  learning_stipend: "Learning budget",
  parental_leave: "Paid parental leave",
  wellness_gym: "Wellness and commuter support",
  wlb: "Protected work-life balance",
  generous_pto: "Generous paid time off",
  four_day_week: "4-day week or flexible hours",
  sabbatical: "Paid sabbaticals",
  equity: "Equity or stock",
  performance_bonus: "Performance bonus",
  retirement_match: "Retirement or pension contributions",
  autonomy: "Autonomy and few meetings",
  ai_rd: "Modern tools and AI",
  mentorship: "Mentorship and career growth",
  global_mobility: "Work from anywhere or relocation support",
  transparency: "Open, transparent leadership",
};

type SettingsLike = Partial<AppSettings> | null | undefined;

function fromCodes<T extends string>(codes: Record<T, string>, saved: string | undefined | null): T[] {
  const set = new Set((saved || "").split(",").map((c) => c.trim()));
  return (Object.keys(codes) as T[]).filter((k) => set.has(codes[k]));
}

/**
 * The plan that searches exactly what the old settings searched, without AI: every saved title
 * becomes a search word of one main direction, and the dream profile's limits carry over.
 */
export function planFromSettings(settings: SettingsLike): SearchPlan {
  if (!settings) return emptyPlan();
  const profile: Partial<DreamJobProfile> = settings.dream_job_profile || {};
  const savedSources = new Set(settings.scraping_sources || []);
  const linkedinTitles = settings.linkedin_search_queries || [];
  // The MyCareersFuture list was only searched when that site was on. Otherwise it may still hold
  // the database's sample titles, which the user never chose.
  const cfTitles =
    savedSources.has("careers_future") || linkedinTitles.length === 0 ? settings.careers_future_search_queries || [] : [];
  const titles = cleanTerms([...linkedinTitles, ...cfTitles]);
  const hasLocation = Boolean(settings.linkedin_location?.trim());
  const place = hasLocation ? resolveGeoLocation(settings.linkedin_location, settings.linkedin_geo_id) : null;
  const relocation = (profile.relocation_preference || []).filter(Boolean);
  const stages = (profile.company_stages || []).filter(Boolean);

  return sanitizePlan({
    ownWords: profile.search_intent || "",
    notes: [
      relocation.length ? `Open to relocating: ${relocation.join(", ")}` : "",
      stages.length ? `Preferred company stage: ${stages.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n")
      .slice(0, PLAN_LIMITS.notes),
    directions: titles.length ? [{ name: titles[0], priority: "main", enabled: true, terms: titles }] : [],
    locations: place
      ? [{ name: place.name, geoId: place.geoId, workModes: fromCodes(WORK_MODE_CODES, settings.linkedin_f_wt || "1,2,3") }]
      : [],
    jobTypes: fromCodes(JOB_TYPE_CODES, settings.linkedin_job_type || "F"),
    seniority: profile.target_seniorities,
    salaryFloor: profile.salary_floor_min
      ? {
          amount: profile.salary_floor_min,
          currency: profile.salary_floor_currency || "SGD",
          period: profile.salary_floor_period,
        }
      : null,
    avoidSkills: profile.dealbreaker_tech_stack,
    blockedCompanies: profile.blacklisted_companies,
    favouriteSkills: profile.favorite_tech_stack,
    culture: (profile.culture_priorities || []).map((id) => CULTURE_NAMES[id] || id),
    dreamMode: settings.job_search_mode === "dream_hunter",
    sources: PLAN_SOURCES.map((id) => ({
      id,
      enabled: savedSources.size ? savedSources.has(id) : id === "linkedin",
      reason: SOURCE_REASONS[id],
    })),
    companies: profile.target_ats_companies,
  });
}
