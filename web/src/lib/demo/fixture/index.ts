import { DEFAULT_THEME_CONFIG } from "@/lib/resume-presets";
import { cleanCompanyName } from "@/lib/company-intel/validators";
import type { CurationPlan, Resume } from "@/types";
import { planFromSettings } from "@/lib/plan/from-settings";
import { basicsFromPlan } from "@/lib/plan/interview/types";
import { resumeFingerprint } from "@/lib/plan/resume-fp";
import { DEMO_TIMEZONE, demoUuid, makeDemoClock, type DemoClock } from "./clock";
import { buildCompanyProfileRow, DEMO_COMPANIES } from "./companies";
import { buildFillerJobs, buildHeroJobs, type DemoJobRow } from "./jobs";
import {
  buildBaseResume,
  DEMO_DREAM_PROFILE,
  DEMO_PERSONA,
  DEMO_CHANGE_REQUEST,
  DEMO_PLAN,
  DEMO_PROPOSED_PLAN,
  DEMO_SCREENING_VAULT,
  DEMO_SEARCH_LOCATIONS,
  DEMO_SKILLS,
} from "./persona";

/** Every table the demo fills, in foreign-key order (parents first). */
export const DEMO_SEED_TABLES = [
  "app_settings",
  "base_resume",
  "resume_style_settings",
  "customized_resumes",
  "jobs",
  "answer_library",
  "cover_letters",
  "job_screening_questions",
  "job_interview_prep",
  "company_profiles",
  "automation_runs",
  "search_plans",
  "plan_interviews",
] as const;

export type DemoSeedTable = (typeof DEMO_SEED_TABLES)[number];
export type DemoFixture = Record<DemoSeedTable, Record<string, unknown>[]>;

type Row = Record<string, unknown>;

const TAILORED: Array<{ jobId: string; n: number; summary: string; skillsFirst: string[]; painPoints: string[] }> = [
  {
    jobId: "demo-gh-4417021",
    n: 1,
    summary:
      "Senior frontend engineer who rebuilt a merchant dashboard used by thousands of businesses, cutting load time by 48%. Eight years of React and TypeScript, owner of a design system used by seven teams, and a habit of testing payment flows end to end.",
    skillsFirst: ["React", "TypeScript", "Next.js", "Design Systems", "Playwright", "Web Performance"],
    painPoints: ["Slow, hard-to-extend merchant dashboard", "Inconsistent UI across teams", "Payment flows that break in production"],
  },
  {
    jobId: "demo-ash-qs-2290",
    n: 2,
    summary:
      "Frontend engineer focused on performance-critical interfaces, from a 60-component design system to large interactive dashboards. Comfortable leading architecture across teams and writing the docs that keep remote teams aligned.",
    skillsFirst: ["TypeScript", "React", "Web Performance", "Storybook", "Testing Library"],
    painPoints: ["Large documents that feel slow", "Editor architecture that must scale with the team"],
  },
  {
    jobId: "demo-li-3877410",
    n: 3,
    summary:
      "Frontend lead-in-practice with eight years building real-time, data-heavy web apps in Next.js and GraphQL. Mentors engineers, runs a frontend guild and ships dashboards operators rely on every day.",
    skillsFirst: ["Next.js", "GraphQL", "React", "TypeScript", "CI/CD"],
    painPoints: ["Real-time tracking UI", "Growing a frontend team"],
  },
  {
    jobId: "demo-ash-pw-0942",
    n: 4,
    summary:
      "React engineer who cares about calm, trustworthy money interfaces. Built fintech dashboards, a shared design system and the tests that keep them reliable.",
    skillsFirst: ["React", "TypeScript", "Design Systems", "Testing Library"],
    painPoints: ["Sharing logic between web and mobile", "Trustworthy money UI"],
  },
  {
    jobId: "demo-li-3999205",
    n: 5,
    summary:
      "Platform-minded frontend engineer: design tokens, a 60-component design system and CI pipelines that keep seven teams shipping weekly with Next.js.",
    skillsFirst: ["Next.js", "Design Systems", "CI/CD", "TypeScript", "Storybook"],
    painPoints: ["Storefront builder experience", "Consistent design tokens"],
  },
];

function tailoredResumeRow(base: ReturnType<typeof buildBaseResume>, spec: (typeof TAILORED)[number], company: string, title: string, clock: DemoClock): Row {
  const skills = [...spec.skillsFirst, ...DEMO_SKILLS.filter((s) => !spec.skillsFirst.includes(s))].slice(0, 12);
  const curation: CurationPlan = {
    strategy_summary: `Position Maya as a ${title.toLowerCase()} by leading with the dashboard and design-system work that matches ${company}'s needs.`,
    verified_primary_identity: "Senior Frontend Engineer",
    role_fit_type: "direct_match",
    tenure_vs_stack_boundary: ["Meridian Ledger: React, Next.js, GraphQL", "Copperleaf Studio: React, D3.js"],
    verified_bridge_keywords: spec.skillsFirst.slice(0, 4),
    target_role_pain_points: spec.painPoints,
    selected_project_names: ["Contrastly"],
    selected_skills: skills,
    missing_skills_acknowledged: [],
    experience_guidance: [],
  };
  return {
    id: demoUuid("tailored", spec.n),
    name: base.name,
    email: base.email,
    phone: base.phone,
    location: base.location,
    professional_title: DEMO_PERSONA.title,
    summary: spec.summary,
    skills,
    education: base.education,
    experience: base.experience,
    projects: base.projects.slice(0, 1),
    certifications: base.certifications,
    languages: base.languages,
    links: base.links,
    custom_sections: [],
    hidden_sections: [],
    section_titles: {},
    theme_config: DEFAULT_THEME_CONFIG,
    curation_plan: curation,
    tailoring_preferences: { target_length: "1_page", focus_tone: "impact_metrics" },
    created_at: clock.hoursAgo(3 + spec.n),
    last_updated: clock.hoursAgo(3 + spec.n),
    resume_link: null,
  };
}

const COVER_LETTERS: Record<string, { n: number; tone: string; content: string }> = {
  "demo-gh-4417021": {
    n: 1,
    tone: "confident_professional",
    content: `Dear Harborline Pay hiring team,

I'm applying for the Senior Frontend Engineer role on the Merchant Dashboard. For the past four years at Meridian Ledger I've owned a very similar product: a dashboard where merchants track payouts, disputes and reports. Rebuilding it in Next.js cut load time by 48%, and weekly active merchants grew by 22% in the quarter after launch.

I also built and maintain the design system seven of our teams ship with, including automated accessibility checks in CI. Your public design-system changelog is a big part of why this role caught my eye: I'd love to help it grow with your design team.

On quality, I introduced Playwright end-to-end tests for our checkout flows, which reduced payment incidents by 35%. I'd bring the same habits to your payouts work, and I'm keen to deepen my knowledge of PCI requirements alongside your compliance team.

Thank you for your time. I'd be glad to walk you through the dashboard rebuild in more detail.

Best regards,
Maya Chen`,
  },
  "demo-ash-pw-0942": {
    n: 2,
    tone: "short_note",
    content: `Hi Pebblewise team,

Budgeting apps live or die on trust, and that's the kind of interface I love building. At Meridian Ledger I rebuilt our merchant dashboard (48% faster) and run the design system our teams rely on. I'd love to bring that care to Pebblewise's web app and help share more of your TypeScript core with mobile.

Thanks for considering me,
Maya`,
  },
};

function interviewPrepRow(jobId: string, n: number, company: string, clock: DemoClock): Row {
  return {
    id: demoUuid("prep", n),
    job_id: jobId,
    company_brief: `${company} cares about clear, trustworthy interfaces and steady engineering habits. Expect questions about design systems, testing and how you work with designers.`,
    technical_questions: [
      {
        question: "How would you share business logic between a React web app and a React Native app?",
        topic: "Architecture",
        answer_guide: "Talk about a shared TypeScript package for domain logic, platform-specific UI, and contract tests that run in both builds.",
      },
      {
        question: "A dashboard page takes 6 seconds to load. Walk us through how you'd fix it.",
        topic: "Performance",
        answer_guide: "Measure first (Web Vitals, profiler), then split bundles, stream server-rendered data, cache queries and virtualise long tables. Mention the 48% improvement at Meridian Ledger.",
      },
      {
        question: "How do you keep a design system consistent across many teams?",
        topic: "Design systems",
        answer_guide: "Tokens as the source of truth, Storybook docs, visual regression tests and a clear contribution process.",
      },
    ],
    behavioral_star: [
      {
        question: "Tell us about a time you improved quality without slowing the team down.",
        situation: "Checkout bugs were reaching production every few weeks.",
        task: "Cut payment incidents without adding a long manual QA step.",
        action: "Added Playwright tests for the five most-used checkout paths and ran them on every pull request.",
        result: "Payment-related incidents fell by 35% in two quarters, and release frequency stayed weekly.",
      },
      {
        question: "Describe a disagreement with a designer and how you resolved it.",
        situation: "A new table design looked great but failed keyboard navigation.",
        task: "Keep the design intent while making it accessible.",
        action: "Prototyped two options and tested both with a screen-reader user together with the designer.",
        result: "We shipped an accessible version that kept the visual design; it became the design-system default.",
      },
    ],
    reverse_questions: [
      "What does success look like for this role in the first six months?",
      "How do frontend and mobile engineers share decisions today?",
      "What would you change about the current release process?",
    ],
    created_at: clock.daysAgo(1),
    updated_at: clock.daysAgo(1),
  };
}

function screeningRows(clock: DemoClock): { library: Row[]; questions: Row[] } {
  const jobId = "demo-gh-4417021";
  const library: Row[] = [
    {
      id: demoUuid("answer", 1),
      question: "Why do you want to work here?",
      notes: "Mention the design system + dashboard overlap.",
      answer:
        "I've spent four years building a payments dashboard very close to yours, and I enjoy making money tools feel calm and clear. Your design-system work and focus on merchants are exactly what I want to keep doing.",
      source_job_id: jobId,
      source_company: "Harborline Pay",
      created_at: clock.daysAgo(1),
      updated_at: clock.daysAgo(1),
    },
    {
      id: demoUuid("answer", 2),
      question: "Describe a project you're proud of.",
      notes: null,
      answer:
        "Rebuilding the Meridian Ledger merchant dashboard in Next.js: load time dropped by 48% and weekly active merchants grew by 22%. I led the plan, split the work across three engineers and added tests so the rebuild didn't slow releases.",
      source_job_id: null,
      source_company: null,
      created_at: clock.daysAgo(9),
      updated_at: clock.daysAgo(9),
    },
    {
      id: demoUuid("answer", 3),
      question: "What are your salary expectations?",
      notes: null,
      answer: "Between SGD 11,000 and 13,000 per month, depending on the full package.",
      source_job_id: null,
      source_company: null,
      created_at: clock.daysAgo(20),
      updated_at: clock.daysAgo(20),
    },
  ];
  const questions: Row[] = [
    {
      id: demoUuid("question", 1),
      job_id: jobId,
      position: 0,
      question: "Why do you want to work at Harborline Pay?",
      notes: "Dashboard overlap, design system",
      answer: String(library[0].answer),
      max_length: 500,
      library_id: demoUuid("answer", 1),
      created_at: clock.daysAgo(1),
      updated_at: clock.daysAgo(1),
    },
    {
      id: demoUuid("question", 2),
      job_id: jobId,
      position: 1,
      question: "Are you legally authorised to work in Singapore?",
      notes: null,
      answer: "Yes. I'm a Singapore Citizen.",
      max_length: null,
      library_id: null,
      created_at: clock.daysAgo(1),
      updated_at: clock.daysAgo(1),
    },
    {
      id: demoUuid("question", 3),
      job_id: jobId,
      position: 2,
      question: "Tell us about a time you improved the performance of a web app.",
      notes: "Use the 48% dashboard number",
      answer:
        "At Meridian Ledger our merchant dashboard took over 5 seconds to load. I profiled it, moved data fetching to the server, split the bundle by route and virtualised the reports table. Load time fell by 48% and weekly active merchants rose by 22%.",
      max_length: 1000,
      library_id: null,
      created_at: clock.daysAgo(1),
      updated_at: clock.daysAgo(1),
    },
  ];
  return { library, questions };
}

function automationRuns(clock: DemoClock): Row[] {
  const run = (n: number, workflow_id: string, workflow_name: string, hoursAgo: number, seconds: number, summary: string, metrics: Row, status = "success") => ({
    id: demoUuid("run", n),
    workflow_name,
    workflow_id,
    status,
    trigger_type: "local_cli",
    started_at: clock.hoursAgo(hoursAgo),
    completed_at: clock.hoursAgo(hoursAgo - seconds / 3600),
    duration_seconds: seconds,
    summary,
    metrics,
    error_count: 0,
    warning_count: status === "warning" ? 2 : 0,
    error_message: null,
    errors_list: [],
    log_output: null,
    created_at: clock.hoursAgo(hoursAgo),
  });
  return [
    run(1, "scrape_jobs", "Daily Job Scraper", 6, 214, "Saved 23 new jobs from 4 sources.", { jobs_saved: 23, sources: ["linkedin", "careers_future", "remote_ok", "ats"] }),
    run(2, "score_jobs", "AI Job Scorer", 5.5, 388, "Scored 18 jobs.", { jobs_scored: 18, successful_scores: 18, failed_scores: 0 }),
    run(3, "customize_resumes", "ATS Resume Tailor", 5, 241, "Tailored 2 resumes.", { resumes_tailored: 2, failed_count: 0 }),
    run(4, "job_manager", "Job Expiration Manager", 4.8, 96, "Checked 40 jobs; 3 have closed.", { jobs_checked: 40, jobs_closed: 3 }),
    run(5, "scrape_jobs", "Daily Job Scraper", 30, 198, "Saved 19 new jobs from 4 sources.", { jobs_saved: 19, sources: ["linkedin", "careers_future", "remote_ok", "ats"] }, "warning"),
    run(6, "score_jobs", "AI Job Scorer", 29.5, 352, "Scored 15 jobs.", { jobs_scored: 15, successful_scores: 15, failed_scores: 0 }),
  ];
}

/** The plan in use, the one made from the old settings before it, and a suggested change to decide on. */
function planRows(clock: DemoClock, settings: Row, resume: Resume): Row[] {
  const resume_fp = resumeFingerprint(resume);
  return [
    {
      id: demoUuid("plan", 1),
      version: 1,
      status: "superseded",
      origin: "upgrade",
      plan: planFromSettings(settings),
      resume_fp,
      created_at: clock.daysAgo(12),
      approved_at: clock.daysAgo(12),
    },
    {
      id: demoUuid("plan", 2),
      version: 2,
      status: "active",
      origin: "edit",
      plan: DEMO_PLAN,
      resume_fp,
      created_at: clock.daysAgo(8),
      approved_at: clock.daysAgo(8),
    },
    {
      id: demoUuid("plan", 3),
      version: null,
      status: "draft",
      origin: "proposal",
      plan: DEMO_PROPOSED_PLAN,
      resume_fp: null,
      created_at: clock.daysAgo(1),
      approved_at: null,
    },
  ];
}

/**
 * The whole demo workspace as rows per table. Dates are relative to `now`, so the same
 * fixture always looks recent.
 */
export function buildDemoFixture(now: Date = new Date()): DemoFixture {
  const clock = makeDemoClock(now);
  const base = buildBaseResume(clock.iso());

  const jobs: DemoJobRow[] = [...buildHeroJobs(clock), ...buildFillerJobs(clock)];
  const jobById = new Map(jobs.map((j) => [j.job_id, j]));

  const tailored = TAILORED.map((spec) => {
    const job = jobById.get(spec.jobId)!;
    job.customized_resume_id = demoUuid("tailored", spec.n);
    job.resume_score_stage = "custom";
    job.resume_score = Math.min(97, Number(job.resume_score) + 4);
    const dream = job.dream_score as number | null;
    job.total_score = dream == null ? job.resume_score : Math.round((Number(job.resume_score) + dream) / 2);
    return tailoredResumeRow(base, spec, job.company, job.job_title, clock);
  });

  const coverLetters = Object.entries(COVER_LETTERS).map(([jobId, letter]) => ({
    id: demoUuid("cover", letter.n),
    job_id: jobId,
    content: letter.content,
    tone: letter.tone,
    created_at: clock.daysAgo(1),
    updated_at: clock.daysAgo(1),
  }));

  const { library, questions } = screeningRows(clock);

  // Applied today counts toward the daily goal (1 of 3); the streak ran through yesterday.
  const habitState = {
    current_streak: 6,
    longest_streak: 11,
    last_completed_date: clock.dateKey(1),
    lives: 1,
    life_earned_date: null,
    frozen_dates: [],
    triage_date: clock.dateKey(0),
    triage_count_today: 2,
    locked_date: null,
    locked_count_today: 0,
    goal_completed_date: clock.dateKey(1),
    xp: 1240,
    total_applies: 23,
    total_reviews: 148,
    badges: [],
  };

  const appSettings: Row = {
    id: demoUuid("settings", 1),
    llm_api_key: null,
    linkedin_search_queries: ["Senior Frontend Engineer", "Staff Frontend Engineer", "Product Engineer"],
    linkedin_location: "Singapore",
    linkedin_geo_id: "102454443",
    careers_future_search_queries: ["Senior Frontend Engineer", "React Developer"],
    scraping_sources: ["linkedin", "careers_future", "remote_ok", "ats"],
    schedule_timezone: DEMO_TIMEZONE,
    schedule_hour: 8,
    schedule_minute: 0,
    last_scraped_at: clock.hoursAgo(6),
    dream_job_profile: DEMO_DREAM_PROFILE,
    search_locations: DEMO_SEARCH_LOCATIONS,
    job_search_mode: "dream_hunter",
    automation_mode: "local",
    setup_step: 6,
    setup_completed: true,
    daily_apply_goal: 3,
    habit_state: habitState,
    screening_vault: DEMO_SCREENING_VAULT,
    created_at: clock.daysAgo(45),
    updated_at: clock.iso(),
  };

  const companyProfiles = DEMO_COMPANIES.map((c) =>
    buildCompanyProfileRow(c, clock, cleanCompanyName(c.name).toLowerCase())
  );

  return {
    app_settings: [appSettings],
    base_resume: [
      {
        id: demoUuid("resume", 1),
        resume_data: base as unknown as Resume,
        created_at: clock.daysAgo(45),
        updated_at: clock.daysAgo(3),
      },
    ],
    resume_style_settings: [
      {
        id: demoUuid("style", 1),
        name: "Modern Tech",
        preset: "modern_tech",
        is_active: true,
        theme_config: DEFAULT_THEME_CONFIG,
        created_at: clock.daysAgo(45),
        updated_at: clock.daysAgo(45),
      },
    ],
    customized_resumes: tailored,
    jobs,
    answer_library: library,
    cover_letters: coverLetters,
    job_screening_questions: questions,
    job_interview_prep: [
      interviewPrepRow("demo-ash-pw-0942", 1, "Pebblewise", clock),
      interviewPrepRow("demo-gh-4417021", 2, "Harborline Pay", clock),
    ],
    company_profiles: companyProfiles,
    automation_runs: automationRuns(clock),
    search_plans: planRows(clock, appSettings, base as unknown as Resume),
    plan_interviews: [
      {
        id: demoUuid("interview", 1),
        kind: "change",
        status: "open",
        revision: 2,
        basics: basicsFromPlan(DEMO_PLAN),
        turns: [{ question: null, answer: { choices: [], text: DEMO_CHANGE_REQUEST, skipped: false } }],
        recap: { brief: DEMO_PROPOSED_PLAN.brief, missing: [], clashes: [], companyMatters: false },
        next_step: "any",
        created_at: clock.daysAgo(1),
        updated_at: clock.daysAgo(1),
      },
    ],
  };
}
