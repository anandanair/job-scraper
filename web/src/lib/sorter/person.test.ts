import { describe, expect, it } from "vitest";
import { emptyPlan, type SearchPlan } from "@/lib/plan/types";
import type { Resume } from "@/types";
import { assertNoPrivateDetails, personText, whereText, yearsOfWork } from "./person";

const plan: SearchPlan = {
  ...emptyPlan(),
  directions: [
    { id: "a", name: "Hospital nursing", priority: "main", enabled: true, reason: "", terms: ["Registered Nurse", "Ward Nurse"], remoteTags: [] },
    { id: "b", name: "Teaching", priority: "fine", enabled: false, reason: "", terms: ["Nurse Educator"], remoteTags: [] },
  ],
  seniority: ["senior"],
  avoidWork: ["Night-only roles"],
};

const job = (job_title: string, start_date: string, end_date: string, more = {}) => ({ job_title, company: "Clinic", start_date, end_date, ...more });

const resume = {
  name: "Mira Baker",
  email: "mira.b@example.org",
  phone: "+65 9123 4567",
  location: "12 Elm Street, Leeds",
  summary: "Call me on 91234567",
  skills: ["Triage", "Wound care (see miranurse.example.com/work)", "Mira Baker method", "ask mira.b@example.org", "SMS 9123 4567", "Lives at 12 Elm Street Leeds"],
  experience: [
    job("Senior Nurse", "Jan 2020", "Jan 2024", { description: "secret detail" }),
    job("Career break", "2018", "2020"),
    job("Hidden job", "2010", "2018", { hidden: true }),
    job("Bakery assistant", "Jan 2016", "Jan 2018"),
  ],
  certifications: [{ name: "BLS 2019-2023" }],
  languages: ["English"],
  links: { portfolio: "https://www.miranurse.example.com/work" },
} as unknown as Partial<Resume>;

describe("where the person wants to work", () => {
  const at = (name: string) => whereText(resume, { ...plan, locations: [{ name, geoId: "", workModes: ["onsite", "remote"] }], workAuthorization: "British citizen" });

  it("comes from the plan", () => {
    expect(at("Leeds, United Kingdom")).toBe(
      "WHERE THIS PERSON WANTS TO WORK\n- Leeds, United Kingdom: at the workplace, or working from home\nPermission to work: British citizen"
    );
  });

  it("never holds their address, also when it is in the plan", () => {
    expect(at("12 Elm Street, Leeds")).not.toContain("Elm");
  });
});

describe("the profile the sorter sees", () => {
  const text = personText(resume, plan);

  it("holds past titles, years, skills and the wanted work", () => {
    expect(text).toContain("Past job titles, newest first: Senior Nurse; Bakery assistant");
    expect(text).toContain("about 6 years in total");
    expect(text).toContain("- Hospital nursing (main goal): Registered Nurse, Ward Nurse");
    expect(text).toContain("Level: senior");
    expect(text).toContain("Not wanted: Night-only roles");
    expect(text).toContain("BLS 2019-2023");
    expect(text).not.toMatch(/Teaching|Hidden job|Career break|secret detail/);
  });

  it("never holds the name, email, phone, address or links, even from free text", () => {
    expect(text).not.toMatch(/mira|example|9123|4567|elm street/i);
    expect(text).toContain("Triage, Wound care");
  });

  it("works without a resume", () => {
    expect(personText(null, plan)).toContain("WORK THEY WANT");
  });

  it("stops when a private detail is still there", () => {
    for (const leak of ["by Mira Baker", "a@b.co", "call 65-9123-4567", "12 Elm Street, Leeds"]) {
      expect(() => assertNoPrivateDetails(leak, resume)).toThrow("nothing was sent");
    }
    expect(() => assertNoPrivateDetails("Baker, 2019-2023", resume)).not.toThrow();
  });
});

it("counts jobs held at the same time once", () => {
  expect(yearsOfWork([job("A", "Jan 2018", "Jan 2022"), job("B", "Jan 2020", "Jan 2023"), job("C", "?", "")])).toBeCloseTo(5, 1);
});
