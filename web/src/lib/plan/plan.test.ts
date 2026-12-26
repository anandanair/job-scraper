import { describe, expect, it } from "vitest";
import type { AppSettings } from "@/types";
import { planFromSettings } from "./from-settings";
import { planTerms, planToProfile, termDirections } from "./to-profile";
import { emptyPlan } from "./types";
import { cleanTerms, planProblems, sanitizePlan } from "./validate";

const settings = (over: Partial<AppSettings> = {}): Partial<AppSettings> => ({
  scraping_sources: ["linkedin", "careers_future"],
  linkedin_search_queries: ["Ward Nurse", "Clinic Nurse"],
  careers_future_search_queries: ["ward nurse", "staff nurse"],
  linkedin_location: "Singapore",
  linkedin_f_wt: "1,3",
  linkedin_job_type: "F,P",
  ...over,
});

describe("planFromSettings", () => {
  it("turns saved titles into one main direction that searches the same words", () => {
    const plan = planFromSettings(settings());
    expect(plan.directions).toHaveLength(1);
    expect(plan.directions[0]).toMatchObject({ name: "Ward Nurse", priority: "main", enabled: true });
    expect(planTerms(plan)).toEqual(["Ward Nurse", "Clinic Nurse", "staff nurse"]);
    expect(plan.locations).toEqual([{ name: "Singapore", geoId: "102454443", workModes: ["hybrid", "onsite"] }]);
    expect(plan.jobTypes).toEqual(["full_time", "part_time"]);
    expect(plan.sources.filter((s) => s.enabled).map((s) => s.id)).toEqual(["linkedin", "careers_future"]);
    expect(planProblems(plan)).toEqual([]);
  });

  it("keeps a dream user's limits and wishes", () => {
    const plan = planFromSettings(
      settings({
        job_search_mode: "dream_hunter",
        dream_job_profile: {
          target_titles: [],
          target_seniorities: ["senior"],
          salary_floor_min: 8000,
          salary_floor_currency: "SGD",
          salary_floor_period: "month",
          dealbreaker_tech_stack: ["PHP"],
          favorite_tech_stack: ["React"],
          blacklisted_companies: ["Acme"],
          culture_priorities: ["wlb", "Kind people"],
          relocation_preference: ["Tokyo"],
          target_ats_companies: ["stripe"],
          search_intent: "Work with customers",
        } as unknown as AppSettings["dream_job_profile"],
      })
    );
    expect(plan).toMatchObject({
      brief: "Work with customers\nOpen to relocating: Tokyo",
      seniority: ["senior"],
      salaryFloor: { amount: 8000, currency: "SGD", period: "month" },
      avoidSkills: ["PHP"],
      blockedCompanies: ["Acme"],
      likes: [
        { text: "React", about: "skill", weight: "nice", guessed: false },
        { text: "Protected work-life balance", about: "company", weight: "nice", guessed: false },
        { text: "Kind people", about: "company", weight: "nice", guessed: false },
      ],
      companies: ["stripe"],
    });
  });

  it("invents nothing for an empty setup", () => {
    expect(planFromSettings(null)).toEqual(emptyPlan());
    const plan = planFromSettings({});
    expect(plan.directions).toEqual([]);
    expect(plan.locations).toEqual([]);
    expect(plan.salaryFloor).toBeNull();
    expect(planProblems(plan).length).toBeGreaterThan(0);
  });

  it("ignores the MyCareersFuture list while that site is off (it may hold sample titles)", () => {
    const plan = planFromSettings(
      settings({ scraping_sources: ["linkedin"], careers_future_search_queries: ["Software Engineer"] })
    );
    expect(planTerms(plan)).toEqual(["Ward Nurse", "Clinic Nurse"]);
  });

  it("leaves MyCareersFuture out of a plan outside Singapore", () => {
    const plan = planFromSettings(settings({ linkedin_location: "Germany", linkedin_geo_id: "" }));
    expect(plan.sources.map((s) => s.id)).toEqual(["linkedin", "remote_ok", "ats"]);
  });
});

describe("sanitizePlan", () => {
  it("never throws and is stable when run twice", () => {
    for (const bad of [null, 5, "x", [], { directions: "no", locations: [null], salaryFloor: { amount: "abc" } }]) {
      const once = sanitizePlan(bad);
      expect(sanitizePlan(once)).toEqual(once);
    }
    const full = planFromSettings(settings());
    expect(sanitizePlan(JSON.parse(JSON.stringify(full)))).toEqual(full);
  });

  it("converts a plan saved in the older format without losing anything", () => {
    const plan = sanitizePlan({ ownWords: "Quiet work", notes: "Near a park", favouriteSkills: ["Pastry"], culture: ["Kind people"] });
    expect(plan.brief).toBe("Quiet work\nNear a park");
    expect(plan.likes.map((l) => [l.text, l.about, l.weight])).toEqual([["Pastry", "skill", "nice"], ["Kind people", "company", "nice"]]);
    expect(plan).not.toHaveProperty("ownWords");
    expect(plan.avoidWork).toEqual([]);
    expect(sanitizePlan(plan)).toEqual(plan);
  });

  it("splits OR into separate plain terms", () => {
    expect(cleanTerms(['"Site Manager" OR (Foreman)', "Builder | Mason", "builder"])).toEqual([
      "Site Manager",
      "Foreman",
      "Builder",
      "Mason",
    ]);
  });

  it("gives directions unique ids, also for non-Latin names", () => {
    const plan = sanitizePlan({ directions: [{ name: "Chef", terms: ["chef"] }, { name: "Chef", terms: ["cook"] }, { name: "看護師", terms: ["看護師"] }] });
    expect(plan.directions.map((d) => d.id)).toEqual(["chef", "chef-2", "看護師"]);
  });

  it("keeps one location for now", () => {
    expect(sanitizePlan({ locations: [{ name: "Berlin" }, { name: "Paris" }] }).locations).toHaveLength(1);
  });
});

describe("planToProfile", () => {
  const plan = sanitizePlan({
    directions: [
      { name: "Fine", priority: "fine", terms: ["barista", "Chef"] },
      { name: "Main", priority: "main", terms: ["chef", "sous chef"] },
      { name: "Off", enabled: false, terms: ["waiter"] },
    ],
    avoidSkills: ["sushi"],
    blockedCompanies: ["Acme"],
    seniority: ["senior"],
    brief: "You want to cook.",
    likes: [{ text: "Pastry", about: "skill" }, { text: "Small team", about: "job" }, { text: "Kind people", about: "company" }],
  });

  it("orders main goals first and leaves out directions that are off", () => {
    expect(planTerms(plan)).toEqual(["chef", "sous chef", "barista"]);
    expect(planToProfile(plan)).toMatchObject({
      target_titles: ["chef", "sous chef", "barista"],
      dealbreaker_tech_stack: ["sushi"],
      blacklisted_companies: ["Acme"],
      target_seniorities: ["senior"],
      favorite_tech_stack: ["Pastry"], // RemoteOK filters on these, so only skills
      culture_priorities: ["Kind people"],
      search_intent: "You want to cook.",
    });
  });

  it("credits a shared word to the main direction", () => {
    expect(Object.fromEntries(termDirections(plan))).toEqual({ chef: "main", "sous chef": "main", barista: "fine" });
  });
});

it("still opens a plan from when there was a dream mode", () => {
  expect(sanitizePlan({ brief: "Ward work", dreamMode: true })).toEqual({ ...sanitizePlan({ brief: "Ward work" }) });
});
