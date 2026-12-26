import { emptyPlan, type SearchPlan } from "@/lib/plan/types";
import type { DreamJobProfile, Resume, ScreeningVault, SearchLocation } from "@/types";

/**
 * The demo persona. Every person, company, school and link here is made up. Phone numbers
 * use the 555-01xx range and emails use example.com, both reserved for fiction.
 */

export const DEMO_PERSONA = {
  name: "Maya Chen",
  email: "maya.chen@example.com",
  phone: "+1 (555) 010-2147",
  location: "Singapore",
  title: "Senior Frontend Engineer",
};

export const DEMO_LINKS = [
  { id: "link-portfolio", label: "Portfolio", url: "https://mayachen.example.com" },
  { id: "link-github", label: "GitHub", url: "https://github.example.com/mayachen" },
  { id: "link-linkedin", label: "LinkedIn", url: "https://linkedin.example.com/in/mayachen" },
];

export const DEMO_SKILLS = [
  "TypeScript",
  "React",
  "Next.js",
  "Node.js",
  "GraphQL",
  "Design Systems",
  "Accessibility (WCAG 2.2)",
  "Web Performance",
  "Testing Library",
  "Playwright",
  "Tailwind CSS",
  "D3.js",
  "PostgreSQL",
  "CI/CD",
  "Storybook",
  "Product Analytics",
];

export function buildBaseResume(nowIso: string): Omit<Resume, "id" | "created_at"> & { created_at?: string } {
  return {
    name: DEMO_PERSONA.name,
    email: DEMO_PERSONA.email,
    phone: DEMO_PERSONA.phone,
    location: DEMO_PERSONA.location,
    professional_title: DEMO_PERSONA.title,
    summary:
      "Frontend engineer with 8 years of experience building fast, accessible web products in fintech and developer tools. I lead design-system work, turn messy dashboards into tools people enjoy using, and mentor engineers on React, TypeScript and testing.",
    skills: DEMO_SKILLS,
    education: [
      {
        degree: "B.Sc.",
        field_of_study: "Computer Science",
        institution: "Riverbend University",
        start_year: "2012",
        end_year: "2016",
      },
    ],
    experience: [
      {
        job_title: "Senior Frontend Engineer",
        company: "Meridian Ledger",
        location: "Singapore",
        start_date: "Mar 2021",
        end_date: "Present",
        technologies: ["TypeScript", "React", "Next.js", "GraphQL", "Storybook", "Playwright"],
        bullets: [
          "Led the rebuild of the merchant dashboard in Next.js, cutting page load time by 48% and raising weekly active merchants by 22%.",
          "Built and now maintain a 60-component design system used by 7 product teams, with automated accessibility checks in CI.",
          "Introduced Playwright end-to-end tests for checkout flows, reducing payment-related production incidents by 35%.",
          "Mentor 4 engineers; run the monthly frontend guild and the team's code-review guidelines.",
        ],
        description: null,
      },
      {
        job_title: "Frontend Engineer",
        company: "Copperleaf Studio",
        location: "Remote",
        start_date: "Jun 2018",
        end_date: "Feb 2021",
        technologies: ["React", "Redux", "D3.js", "Node.js", "PostgreSQL"],
        bullets: [
          "Shipped an analytics product with interactive D3 charts used by 300+ B2B customers.",
          "Migrated a 90k-line JavaScript codebase to TypeScript over two quarters without a feature freeze.",
          "Worked with designers to run usability tests that shaped the onboarding flow, lifting trial-to-paid conversion by 11%.",
        ],
        description: null,
      },
      {
        job_title: "Software Engineer",
        company: "Bluegate Systems",
        location: "Singapore",
        start_date: "Jul 2016",
        end_date: "May 2018",
        technologies: ["JavaScript", "Angular", "Java", "REST APIs"],
        bullets: [
          "Built internal tools for logistics operations used by 200 staff daily.",
          "Cut the build pipeline from 25 to 8 minutes by caching dependencies and parallelising test suites.",
        ],
        description: null,
      },
    ],
    projects: [
      {
        name: "Contrastly",
        role: "Creator",
        url: "https://contrastly.example.com",
        date: "2023",
        technologies: ["TypeScript", "React", "Web Workers"],
        bullets: [
          "Open-source color-contrast checker for design tokens; 2.1k stars and used in 40+ design systems.",
        ],
        description: null,
      },
      {
        name: "Tiny Charts",
        role: "Maintainer",
        url: "https://tinycharts.example.com",
        date: "2021 - Present",
        technologies: ["TypeScript", "SVG", "D3.js"],
        bullets: ["A 6 KB charting library for dashboards; focused on keyboard and screen-reader support."],
        description: null,
      },
    ],
    certifications: [{ name: "Certified Professional in Accessibility Core Competencies", issuer: "Accessibility Guild", year: "2022" }],
    languages: ["English", "Mandarin"],
    links: DEMO_LINKS,
    custom_sections: [],
    parsed_at: nowIso,
    last_updated: nowIso,
  };
}

export const DEMO_SEARCH_LOCATIONS: SearchLocation[] = [
  { id: "loc-sg", name: "Singapore", country: "Singapore", geoId: "102454443", enabled: true },
  { id: "loc-us-remote", name: "United States (Remote)", country: "United States", geoId: "103644278", enabled: true },
  { id: "loc-remote", name: "Remote", country: "Worldwide", enabled: true },
];

export const DEMO_DREAM_PROFILE: DreamJobProfile = {
  target_titles: ["Senior Frontend Engineer", "Staff Frontend Engineer", "Product Engineer"],
  target_seniorities: ["senior", "lead"],
  workplace_models: ["remote", "hybrid"],
  relocation_preference: [],
  salary_floor_min: 9000,
  salary_floor_currency: "SGD",
  salary_floor_period: "month",
  favorite_tech_stack: ["TypeScript", "React", "Next.js", "GraphQL"],
  dealbreaker_tech_stack: ["jQuery"],
  company_stages: ["scaleup", "startup"],
  culture_priorities: ["autonomy", "mentorship", "wlb"],
  blacklisted_companies: [],
  target_ats_companies: [],
  search_intent:
    "Senior frontend or product engineering roles where I can own a design system or a complex dashboard. Remote or hybrid in Singapore.",
};

/** What the demo's plan adds to the old settings: a second direction, a suggestion and a limit. */
export const DEMO_PLAN: SearchPlan = {
  ...emptyPlan(),
  brief:
    "You want senior frontend or product engineering work where you own a design system or a complex dashboard. Remote or hybrid in Singapore, for at least SGD 9,000 a month. You'd take a full stack role for now, but nothing with on-call. Time to do the work properly and mentoring others matter more to you than the exact tools.",
  directions: [
    {
      id: "frontend-engineering",
      name: "Frontend engineering",
      priority: "main",
      enabled: true,
      reason: "",
      terms: ["Senior Frontend Engineer", "Staff Frontend Engineer", "Design Systems Engineer", "UI Engineer", "React Developer"],
      remoteTags: ["react", "frontend"],
    },
    {
      id: "product-engineering",
      name: "Product engineering",
      priority: "main",
      enabled: true,
      reason: "",
      terms: ["Product Engineer", "Senior Product Engineer", "Software Engineer Dashboard"],
      remoteTags: ["product"],
    },
    {
      id: "full-stack-work",
      name: "Full stack work",
      priority: "fine",
      enabled: true,
      reason: "",
      terms: ["Full Stack Engineer", "Node.js React Engineer"],
      remoteTags: ["fullstack"],
    },
    {
      id: "engineering-leadership",
      name: "Engineering leadership",
      priority: "main",
      enabled: false,
      reason: "You've led a design system across several teams, which is close to what these roles ask for.",
      terms: ["Frontend Engineering Manager", "Frontend Team Lead"],
      remoteTags: [],
    },
  ],
  locations: [{ name: "Singapore", geoId: "102454443", workModes: ["remote", "hybrid"] }],
  jobTypes: ["full_time"],
  seniority: ["senior", "lead"],
  salaryFloor: { amount: 9000, currency: "SGD", period: "month" },
  languages: ["English"],
  dealbreakers: ["No on-call work"],
  avoidWork: ["Agency work"],
  avoidSkills: ["jQuery"],
  likes: [
    { text: "Time for engineering quality", about: "job", weight: "important", guessed: false },
    { text: "Mentoring others", about: "job", weight: "important", guessed: false },
    { text: "Small team", about: "job", weight: "nice", guessed: false },
    { text: "TypeScript", about: "skill", weight: "nice", guessed: false },
    { text: "React", about: "skill", weight: "nice", guessed: true },
    { text: "GraphQL", about: "skill", weight: "nice", guessed: true },
  ],
  dreamMode: true,
  sources: [
    { id: "linkedin", enabled: true, reason: "The largest choice of jobs in most places" },
    { id: "careers_future", enabled: true, reason: "Singapore's national job site" },
    { id: "remote_ok", enabled: true, reason: "Remote jobs from around the world" },
    { id: "ats", enabled: false, reason: "Add companies you'd like to work for to use this" },
  ],
};

/** A change the demo user asked for, waiting for a decision. */
export const DEMO_CHANGE_REQUEST = "I'd also like platform work, as long as it's close to the frontend.";

export const DEMO_PROPOSED_PLAN: SearchPlan = {
  ...DEMO_PLAN,
  brief: DEMO_PLAN.brief.replace("You'd take a full stack role", "Platform work is welcome too when it stays close to the frontend. You'd take a full stack role"),
  directions: DEMO_PLAN.directions.map((d) =>
    d.id === "frontend-engineering" ? { ...d, terms: [...d.terms, "Frontend Platform Engineer", "Web Platform Engineer"] } : d
  ),
  likes: [{ text: "Frontend platform work", about: "job", weight: "nice", guessed: false }, ...DEMO_PLAN.likes],
};

export const DEMO_SCREENING_VAULT: ScreeningVault = {
  work_authorization: "Singapore Citizen. Authorised to work in Singapore; would need sponsorship for the US.",
  sponsorship_required: "Only for US-based roles",
  notice_period: "4 weeks",
  salary_expectation: "SGD 11,000–13,000 per month",
  relocation_preference: "Open to remote; not relocating this year",
  years_of_experience: "8",
  custom_snippets: [
    { id: "snip-portfolio", label: "Portfolio", value: "https://mayachen.example.com" },
    { id: "snip-pronouns", label: "Pronouns", value: "she/her" },
  ],
};
