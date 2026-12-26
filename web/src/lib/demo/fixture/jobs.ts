import type { ApplicationOutcome, ApplicationStep, JobLikeCheck, JobLimitCheck, ScoreBreakdown, StatusHistoryEntry } from "@/types";
import { planLimits } from "@/lib/scoring/limits";
import type { DemoClock } from "./clock";
import { seededRandom } from "./clock";
import { companyBySlug, type DemoCompany } from "./companies";
import { DEMO_PLAN } from "./persona";

/** A jobs row as the demo seeds it (column names match the jobs table). */
export type DemoJobRow = Record<string, unknown> & { job_id: string; company: string; job_title: string };

type Provider = "linkedin" | "careers_future" | "remote_ok" | "greenhouse" | "lever" | "ashby";

interface JobSpec {
  id: string;
  slug: string;
  title: string;
  level: string;
  location: string;
  workplace: "remote" | "hybrid" | "onsite";
  provider: Provider;
  scrapedHoursAgo: number;
  postedHoursAgo?: number;
  resumeScore: number | null;
  dreamScore?: number | null;
  salary?: { min: number; max: number; currency: string; period: "month" | "year" };
  status?: string;
  interested?: boolean | null;
  matched: string[];
  gaps: string[];
  strengths?: string[];
  redFlags?: string[];
  limits?: JobLimitCheck[];
  advice?: string;
  stack: string[];
  mission: string;
  responsibilities: string[];
  nice?: string[];
}

function applicationUrl(provider: Provider, slug: string, id: string): string {
  switch (provider) {
    case "greenhouse":
      return `https://boards.greenhouse.io/${slug}-demo/jobs/${id.replace(/\D/g, "") || "1001"}`;
    case "lever":
      return `https://jobs.lever.co/${slug}-demo/${id}`;
    case "ashby":
      return `https://jobs.ashbyhq.com/${slug}-demo/${id}`;
    default:
      return `https://careers.example.com/${slug}/${id}`;
  }
}

function describe(spec: JobSpec, company: DemoCompany): string {
  const salary = spec.salary
    ? `\n\n## Pay\n${spec.salary.currency} ${spec.salary.min.toLocaleString("en-US")} – ${spec.salary.max.toLocaleString("en-US")} per ${spec.salary.period}, plus equity and benefits.`
    : "";
  const nice = spec.nice?.length ? `\n\n## Nice to have\n${spec.nice.map((n) => `- ${n}`).join("\n")}` : "";
  return `## About ${company.name}
${company.name} is a ${company.industry.toLowerCase()} company (${company.size_band} people) based in ${company.headquarters}. ${spec.mission}

## What you'll do
${spec.responsibilities.map((r) => `- ${r}`).join("\n")}

## What we're looking for
- ${spec.level === "Lead" ? "8+" : "5+"} years building production web applications
- Deep experience with ${spec.stack.slice(0, 3).join(", ")}
- Care for accessibility, performance and clean, tested code
- Clear written communication; comfortable working with designers and product managers${nice}${salary}

## How we work
${spec.workplace === "remote" ? "Fully remote with a few in-person meetups a year." : spec.workplace === "hybrid" ? "Hybrid: two days a week in the office." : "On-site in our office."} Small teams, weekly releases, and time set aside for engineering quality.

*This is a sample job posting created for Shortlisted's demo mode.*`;
}

/** Lines of a demo posting that answer the plan's likes. */
interface LikeLines {
  skills: string[];
  /** The line that names those skills. */
  skillsLine: string;
  /** The line about small teams and quality, when the posting has one. */
  teamLine: string | null;
}

/** The demo plan's likes, checked against lines that really are in the posting. */
function likeChecks({ skills, skillsLine, teamLine }: LikeLines): JobLikeCheck[] {
  return DEMO_PLAN.likes.map(({ text, about, weight }) => {
    const quote = about === "skill" ? (skills.includes(text) ? skillsLine : null) : text === "Mentoring others" ? null : teamLine;
    return { like: text, weight, status: quote ? "yes" : "unknown", quote };
  });
}

/** The plan's kind of work a title belongs to. */
export function directionOf(title: string) {
  const id = /product/i.test(title) ? "product-engineering" : /full stack/i.test(title) ? "full-stack-work" : "frontend-engineering";
  return DEMO_PLAN.directions.find((d) => d.id === id)!;
}

/** The "what you want" half: its parts add up to the score. */
function wantParts(score: number, title: string, lines: LikeLines, limits: JobLimitCheck[] = []): Partial<ScoreBreakdown> {
  const level = Math.round(score * 0.15);
  const setup = Math.round(score * 0.15);
  const likes = Math.round(score * 0.2);
  const company = Math.round(score * 0.1);
  const direction = directionOf(title);
  return {
    want_direction_score: score - level - setup - likes - company,
    want_level_score: level,
    want_setup_score: setup,
    want_likes_score: likes,
    want_company_score: company,
    direction: direction.id,
    direction_name: direction.name,
    direction_priority: direction.priority,
    limits,
    likes: likeChecks(lines),
    plan_version: 2,
  };
}

function breakdown(spec: JobSpec, company: DemoCompany): ScoreBreakdown {
  const skills = spec.stack.slice(0, 3);
  const lines = {
    skills,
    skillsLine: `Deep experience with ${skills.join(", ")}`,
    teamLine: "Small teams, weekly releases, and time set aside for engineering quality",
  };
  const score = spec.resumeScore ?? 0;
  const part = (max: number, bias = 0) => Math.max(0, Math.min(max, Math.round((score / 100) * max + bias)));
  return {
    hard_skills_score: part(40),
    experience_score: part(30, 1),
    seniority_score: part(20),
    culture_fit_score: part(10),
    ...(spec.dreamScore != null ? wantParts(spec.dreamScore, spec.title, lines, spec.limits) : {}),
    culture_analysis: `${company.name} has a ${company.rating.toFixed(1)}/5 rating from ${company.reviews} reviews. ${company.pros[0]}; ${company.cons[0]?.toLowerCase() ?? "few downsides mentioned"}.`,
    company_intel: {
      company_name: company.name,
      domain: `${company.slug}.example.com`,
      industry: company.industry,
      headquarters: company.headquarters,
      glassdoor_rating: company.rating,
      glassdoor_reviews_count: company.reviews,
      summary: company.culture,
      risk_signals: company.redFlags,
      is_cached: true,
    },
    matched_skills: spec.matched,
    skill_gaps: spec.gaps,
    key_strengths: spec.strengths ?? [
      "8 years of React and TypeScript in production",
      "Design-system ownership across several teams",
    ],
    red_flags: spec.redFlags ?? [],
    actionable_advice:
      spec.advice ??
      `Lead with your design-system and dashboard work at Meridian Ledger, and mention ${spec.gaps[0] ?? "your testing work"} early if you have any exposure to it.`,
  };
}

function baseRow(spec: JobSpec, clock: DemoClock): DemoJobRow {
  const company = companyBySlug(spec.slug);
  const scraped = clock.hoursAgo(spec.scrapedHoursAgo);
  const dream = spec.dreamScore ?? null;
  const total = spec.resumeScore == null ? null : dream == null ? spec.resumeScore : Math.round((spec.resumeScore + dream) / 2);
  return {
    job_id: spec.id,
    company: company.name,
    job_title: spec.title,
    level: spec.level,
    location: spec.location,
    description: describe(spec, company),
    status: spec.status ?? "new",
    is_active: true,
    application_date: null,
    resume_score: spec.resumeScore,
    notes: null,
    scraped_at: scraped,
    last_checked: clock.hoursAgo(Math.min(spec.scrapedHoursAgo, 6)),
    job_state: "new",
    resume_score_stage: "initial",
    is_interested: spec.interested ?? null,
    customized_resume_id: null,
    provider: spec.provider,
    posted_at: clock.hoursAgo(spec.postedHoursAgo ?? spec.scrapedHoursAgo + 3),
    follow_up_at: null,
    next_event_at: null,
    next_event_label: null,
    status_history: [],
    salary_min: spec.salary?.min ?? null,
    salary_max: spec.salary?.max ?? null,
    salary_currency: spec.salary?.currency ?? null,
    salary_period: spec.salary?.period ?? null,
    workplace_type: spec.workplace,
    dream_score: dream,
    total_score: total,
    score_breakdown: spec.resumeScore == null ? null : breakdown(spec, company),
    application_url: applicationUrl(spec.provider, company.slug, spec.id),
    snoozed_until: null,
    last_surfaced_at: null,
    application_steps: [],
    application_outcome: null,
    score_attempts: spec.resumeScore == null ? 0 : 1,
    last_score_error: null,
    scored_at: spec.resumeScore == null ? null : clock.hoursAgo(Math.max(1, spec.scrapedHoursAgo - 1)),
  };
}

const FRONTEND_STACK = ["React", "TypeScript", "Next.js", "GraphQL"];

/** Detailed jobs: these carry tailored resumes, cover letters, interview prep and history. */
export const HERO_JOB_SPECS: JobSpec[] = [
  {
    id: "demo-gh-4417021",
    slug: "harborlinepay",
    title: "Senior Frontend Engineer, Merchant Dashboard",
    level: "Senior",
    location: "Singapore",
    workplace: "hybrid",
    provider: "greenhouse",
    scrapedHoursAgo: 5,
    resumeScore: 92,
    dreamScore: 88,
    salary: { min: 10500, max: 13500, currency: "SGD", period: "month" },
    interested: true,
    matched: ["React", "TypeScript", "Next.js", "Design Systems", "Playwright", "Web Performance", "Accessibility (WCAG 2.2)"],
    gaps: ["Payments compliance (PCI DSS)"],
    strengths: ["Rebuilt a merchant dashboard with a 48% faster load time", "Owns a design system used by 7 teams"],
    advice: "Open with the Meridian Ledger dashboard rebuild; it is almost the same product. Mention any PCI exposure, even indirect.",
    stack: FRONTEND_STACK,
    mission: "We help 40,000 merchants across Southeast Asia get paid faster.",
    responsibilities: [
      "Own the merchant dashboard: payouts, disputes and reporting",
      "Evolve our shared design system with the design team",
      "Set the bar for testing and performance in the web guild",
      "Mentor mid-level engineers",
    ],
    nice: ["Experience with payments or financial dashboards", "PCI DSS awareness"],
  },
  {
    id: "demo-ash-qs-2290",
    slug: "quillstack",
    title: "Staff Frontend Engineer, Editor",
    level: "Staff",
    location: "Remote (US / APAC time zones)",
    workplace: "remote",
    provider: "ashby",
    scrapedHoursAgo: 20,
    resumeScore: 88,
    dreamScore: 91,
    salary: { min: 185000, max: 225000, currency: "USD", period: "year" },
    interested: true,
    matched: ["TypeScript", "React", "Web Performance", "Testing Library", "Storybook"],
    gaps: ["Collaborative editing (CRDTs)", "Staff-level scope"],
    stack: ["TypeScript", "React", "CRDTs", "Web Workers"],
    mission: "Quillstack is the docs platform engineering teams actually enjoy writing in.",
    responsibilities: [
      "Lead the architecture of our rich-text editor",
      "Make large documents feel instant",
      "Partner with design on editing interactions",
      "Raise the technical bar across the frontend team",
    ],
    nice: ["Experience with CRDTs or operational transforms"],
  },
  {
    id: "demo-lv-cl-5510",
    slug: "cinderloop",
    title: "Senior Product Engineer, Canvas",
    level: "Senior",
    location: "Remote",
    workplace: "remote",
    provider: "lever",
    scrapedHoursAgo: 9,
    resumeScore: 85,
    dreamScore: 79,
    interested: null,
    matched: ["React", "TypeScript", "Web Performance", "Design Systems"],
    gaps: ["WebGL", "Rust / WebAssembly"],
    redFlags: ["Two reorganisations in 18 months mentioned in reviews"],
    stack: ["TypeScript", "React", "WebGL", "WebAssembly"],
    mission: "Cinderloop is where product teams design together.",
    responsibilities: ["Build canvas interactions used by millions", "Profile and fix rendering hot paths", "Ship end-to-end features with design"],
  },
  {
    id: "demo-rok-tw-118",
    slug: "tidewaterlabs",
    title: "Frontend Engineer, Data Visualisation",
    level: "Senior",
    location: "Remote (Worldwide)",
    workplace: "remote",
    provider: "remote_ok",
    scrapedHoursAgo: 30,
    resumeScore: 81,
    dreamScore: 84,
    salary: { min: 120000, max: 150000, currency: "USD", period: "year" },
    interested: null,
    matched: ["D3.js", "React", "TypeScript", "Accessibility (WCAG 2.2)"],
    gaps: ["Map rendering (WebGL maps)", "Python"],
    stack: ["React", "D3.js", "TypeScript", "Maps"],
    mission: "We turn climate science into tools that cities use to plan for flooding and heat.",
    responsibilities: ["Build interactive maps and charts", "Visualise uncertainty clearly", "Work with scientists to shape new tools"],
  },
  {
    id: "demo-cf-fw-77120",
    slug: "fernwaylearning",
    title: "Senior Software Engineer (React)",
    level: "Senior",
    location: "Singapore",
    workplace: "onsite",
    provider: "careers_future",
    scrapedHoursAgo: 40,
    resumeScore: 78,
    dreamScore: 62,
    salary: { min: 8500, max: 11500, currency: "SGD", period: "month" },
    interested: null,
    matched: ["React", "TypeScript", "Node.js", "Testing Library"],
    gaps: ["AngularJS migration experience"],
    stack: ["React", "TypeScript", "AngularJS", "Node.js"],
    mission: "Fernway builds learning tools for 300 schools and polytechnics.",
    responsibilities: ["Lead the move from AngularJS to React", "Improve test coverage", "Coach junior engineers"],
  },
  {
    id: "demo-li-3901844",
    slug: "brightwellhealth",
    title: "Senior Frontend Engineer, Patient Experience",
    level: "Senior",
    location: "Boston, MA (Hybrid)",
    workplace: "hybrid",
    provider: "linkedin",
    scrapedHoursAgo: 52,
    resumeScore: 74,
    dreamScore: 58,
    interested: null,
    matched: ["React", "Accessibility (WCAG 2.2)", "Design Systems"],
    gaps: ["Healthcare data standards (FHIR)", "US work authorisation"],
    limits: [{ limit: "No on-call work", status: "unclear", quote: null }],
    redFlags: ["Requires US work authorisation", "Reviews mention 6+ interview rounds"],
    stack: ["React", "TypeScript", "FHIR"],
    mission: "We make healthcare easier to navigate for 8 million patients.",
    responsibilities: ["Build accessible patient-facing flows", "Contribute to the shared component library"],
  },
  // --- Applications in progress -------------------------------------------------------
  {
    id: "demo-li-3877410",
    slug: "northpeaklogistics",
    title: "Lead Frontend Engineer",
    level: "Lead",
    location: "Singapore",
    workplace: "hybrid",
    provider: "linkedin",
    scrapedHoursAgo: 24 * 6,
    resumeScore: 83,
    dreamScore: 75,
    status: "applied",
    interested: true,
    matched: ["Next.js", "GraphQL", "React", "TypeScript"],
    gaps: ["WebSockets at scale"],
    stack: ["Next.js", "GraphQL", "WebSockets"],
    mission: "Northpeak runs fleet and warehouse operations for 600 businesses.",
    responsibilities: ["Lead a team of 5 frontend engineers", "Own the real-time tracking UI"],
  },
  {
    id: "demo-ash-pw-0942",
    slug: "pebblewise",
    title: "Senior React Engineer",
    level: "Senior",
    location: "Remote (APAC)",
    workplace: "remote",
    provider: "ashby",
    scrapedHoursAgo: 24 * 16,
    resumeScore: 87,
    dreamScore: 86,
    status: "interviewing",
    interested: true,
    matched: ["React", "TypeScript", "Testing Library", "Design Systems"],
    gaps: ["React Native"],
    stack: ["React", "React Native", "TypeScript"],
    mission: "Pebblewise helps a million people budget without stress.",
    responsibilities: ["Build budgeting features on web", "Share a TypeScript core with mobile"],
  },
  {
    id: "demo-gh-5520318",
    slug: "sablecrestsecurity",
    title: "Frontend Engineer II, Detection Console",
    level: "Senior",
    location: "Remote (US)",
    workplace: "remote",
    provider: "greenhouse",
    scrapedHoursAgo: 24 * 30,
    resumeScore: 80,
    dreamScore: 77,
    salary: { min: 165000, max: 195000, currency: "USD", period: "year" },
    status: "offer",
    interested: true,
    matched: ["React", "TypeScript", "Web Performance"],
    gaps: ["Security domain knowledge"],
    stack: ["React", "TypeScript", "Virtualised tables"],
    mission: "Sablecrest helps security teams spot attacks sooner.",
    responsibilities: ["Make dense event data readable", "Build fast, virtualised tables"],
  },
  {
    id: "demo-li-3712095",
    slug: "orbitalkitchen",
    title: "Senior Web Engineer, Consumer",
    level: "Senior",
    location: "San Francisco, CA (Remote OK)",
    workplace: "remote",
    provider: "linkedin",
    scrapedHoursAgo: 24 * 34,
    resumeScore: 72,
    dreamScore: 55,
    status: "rejected",
    interested: true,
    matched: ["React", "TypeScript"],
    gaps: ["Experimentation platforms", "Micro-frontends"],
    stack: ["React", "Micro-frontends"],
    mission: "Orbital Kitchen delivers meals from 90,000 restaurants.",
    responsibilities: ["Run A/B tests on the ordering flow", "Improve checkout performance"],
  },
  {
    id: "demo-li-3999205",
    slug: "larkspurcommerce",
    title: "Frontend Platform Engineer",
    level: "Senior",
    location: "Singapore",
    workplace: "hybrid",
    provider: "linkedin",
    scrapedHoursAgo: 28,
    resumeScore: 84,
    dreamScore: 80,
    status: "applied",
    interested: true,
    matched: ["Next.js", "Design Systems", "CI/CD", "TypeScript"],
    gaps: ["Turborepo at scale"],
    stack: ["Next.js", "Design tokens", "Turborepo"],
    mission: "Larkspur powers 12,000 online stores.",
    responsibilities: ["Own the storefront kit", "Improve developer experience for store builders"],
  },
  {
    id: "demo-lv-vf-3310",
    slug: "vantafieldrobotics",
    title: "Senior UI Engineer, Fleet Console",
    level: "Senior",
    location: "Austin, TX (Remote OK)",
    workplace: "remote",
    provider: "lever",
    scrapedHoursAgo: 24 * 29,
    resumeScore: 76,
    dreamScore: 70,
    status: "no_response",
    interested: true,
    matched: ["React", "TypeScript"],
    gaps: ["3D rendering (Three.js)"],
    stack: ["React", "Three.js", "WebSockets"],
    mission: "Vantafield builds robots that move goods inside warehouses.",
    responsibilities: ["Build the real-time fleet console", "Visualise robots in 3D"],
  },
];

function step(id: string, type: ApplicationStep["type"], at: string, done: boolean, createdAt: string, extra: Partial<ApplicationStep> = {}): ApplicationStep {
  return { id, type, at, done, created_at: createdAt, ...extra };
}

/** Hero jobs with their application journeys filled in. */
export function buildHeroJobs(clock: DemoClock): DemoJobRow[] {
  return HERO_JOB_SPECS.map((spec) => {
    const row = baseRow(spec, clock);
    const history = (entries: Array<[string | null, string, string]>): StatusHistoryEntry[] =>
      entries.map(([from, to, at]) => ({ from, to, at }));

    switch (spec.id) {
      case "demo-li-3877410": {
        const appliedAt = clock.daysAgo(2, 3);
        row.application_date = appliedAt;
        row.status_history = history([["new", "applied", appliedAt]]);
        row.follow_up_at = clock.daysFromNow(5, 2);
        row.notes = "Referred by a former colleague. Mention the tracking UI work.";
        break;
      }
      case "demo-ash-pw-0942": {
        const appliedAt = clock.daysAgo(12, 2);
        row.application_date = appliedAt;
        row.status_history = history([
          ["new", "applied", appliedAt],
          ["applied", "interviewing", clock.daysAgo(7, 4)],
        ]);
        row.application_steps = [
          step("st-pw-1", "recruiter_call", clock.daysAgo(7, 4), true, clock.daysAgo(8), {
            feeling: "good",
            note: "Friendly chat about the team and remote setup.",
            contact: { name: "Jordan (Recruiter)" },
          }),
          step("st-pw-2", "technical", clock.daysFromNow(2, 6), false, clock.daysAgo(3), {
            note: "Pairing session on a React component. 60 minutes.",
          }),
        ];
        row.next_event_at = clock.daysFromNow(2, 6);
        row.next_event_label = "Technical interview";
        break;
      }
      case "demo-gh-5520318": {
        const appliedAt = clock.daysAgo(27, 2);
        row.application_date = appliedAt;
        row.status_history = history([
          ["new", "applied", appliedAt],
          ["applied", "interviewing", clock.daysAgo(21, 5)],
          ["interviewing", "offer", clock.daysAgo(1, 7)],
        ]);
        row.application_steps = [
          step("st-sc-1", "recruiter_call", clock.daysAgo(21, 5), true, clock.daysAgo(22), { feeling: "good" }),
          step("st-sc-2", "technical", clock.daysAgo(14, 6), true, clock.daysAgo(16), { feeling: "good", note: "Built a virtualised table. Went well." }),
          step("st-sc-3", "final_round", clock.daysAgo(6, 5), true, clock.daysAgo(9), { feeling: "unsure" }),
          step("st-sc-4", "offer_call", clock.daysFromNow(1, 3), false, clock.daysAgo(1), { note: "Discuss the offer and start date." }),
        ];
        row.next_event_at = clock.daysFromNow(1, 3);
        row.next_event_label = "Offer call";
        break;
      }
      case "demo-li-3712095": {
        const appliedAt = clock.daysAgo(30, 2);
        row.application_date = appliedAt;
        row.status_history = history([
          ["new", "applied", appliedAt],
          ["applied", "interviewing", clock.daysAgo(24, 3)],
          ["interviewing", "rejected", clock.daysAgo(10, 8)],
        ]);
        row.application_steps = [
          step("st-ok-1", "recruiter_call", clock.daysAgo(24, 3), true, clock.daysAgo(25), { feeling: "good" }),
          step("st-ok-2", "technical", clock.daysAgo(15, 5), true, clock.daysAgo(18), { feeling: "unsure" }),
        ];
        row.application_outcome = {
          reasons: ["Went with another candidate"],
          note: "Feedback: strong frontend skills; wanted more experimentation experience.",
          reached_step: "technical",
          closed_at: clock.daysAgo(10, 8),
        } satisfies ApplicationOutcome;
        break;
      }
      case "demo-li-3999205": {
        const appliedAt = clock.hoursAgo(2);
        row.application_date = appliedAt;
        row.status_history = history([["new", "applied", appliedAt]]);
        break;
      }
      case "demo-lv-vf-3310": {
        const appliedAt = clock.daysAgo(25, 3);
        row.application_date = appliedAt;
        row.status_history = history([
          ["new", "applied", appliedAt],
          ["applied", "no_response", clock.daysAgo(4, 2)],
        ]);
        row.application_outcome = { reasons: ["No reply after follow-up"], closed_at: clock.daysAgo(4, 2) };
        break;
      }
    }
    return row;
  });
}

// --- Filler jobs ----------------------------------------------------------------------

const FILLER_COMPANIES = [
  "Amberfall Analytics", "Coralgate", "Driftwood Data", "Emberline", "Foxglove Systems", "Glasshouse AI",
  "Hollowpine", "Ironbark Cloud", "Juniper Ridge", "Kestrel Mobility", "Lanternfish", "Mossway",
  "Nimbleleaf", "Oakhaven Bank", "Pinecrest Media", "Quarrystone", "Ravenmark", "Saltmarsh Games",
  "Thistledown", "Umberlake", "Velvetline", "Willowbyte", "Yarrowfield", "Zephyr Freight",
];

const FILLER_TITLES = [
  "Frontend Engineer", "Senior Frontend Engineer", "Full Stack Engineer (React/Node)", "Software Engineer, Web",
  "Senior UI Engineer", "Product Engineer", "Frontend Developer", "Senior Software Engineer, Frontend",
  "Design Systems Engineer", "Web Platform Engineer", "React Developer", "Staff Frontend Engineer",
];

const FILLER_LOCATIONS: Array<[string, "remote" | "hybrid" | "onsite"]> = [
  ["Singapore", "hybrid"], ["Singapore", "onsite"], ["Remote", "remote"], ["Remote (APAC)", "remote"],
  ["New York, NY", "hybrid"], ["Remote (US)", "remote"], ["Kuala Lumpur, Malaysia", "hybrid"], ["Sydney, Australia", "hybrid"],
];

const FILLER_PROVIDERS: Provider[] = ["linkedin", "linkedin", "linkedin", "careers_future", "remote_ok", "greenhouse", "lever", "ashby"];

const SKILL_POOL = ["React", "TypeScript", "Next.js", "Node.js", "GraphQL", "Design Systems", "Web Performance", "Playwright", "CSS", "Accessibility (WCAG 2.2)"];
const GAP_POOL = ["Vue.js", "Angular", "Go", "Kubernetes", "React Native", "Svelte", "AWS Lambda", "Java", "Figma plugins", "Elixir"];

/** Why a job is only a maybe, in the words a search uses. */
const MAYBE_REASONS = [
  "The daily work is only partly what you want",
  "You have only part of the skills it asks for",
  "The level isn't quite yours",
];
const LOW_PAY = "Pays less than you want";
const SALARY_LIMIT = planLimits(DEMO_PLAN).find((l) => l.kind === "salary")!.label;

/** Found today, whatever the time is, so the status line always has something to count. */
const FOUND_TODAY: Record<number, number> = { 0: 0.2, 1: 0.45, 3: 0.7, 4: 0.5 };
/** Liked, with no resume made for it yet. */
const LIKED = new Set([9, 15]);

/**
 * About 70 lighter jobs from a fixed seed: good ones, some in Maybe, a few added by hand without a
 * score, dismissed ones and a history of past applications, so lists, filters, the funnel and
 * analytics all have something to show.
 */
export function buildFillerJobs(clock: DemoClock, count = 72): DemoJobRow[] {
  const rand = seededRandom(20261221);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];
  const rows: DemoJobRow[] = [];
  for (let i = 0; i < count; i++) {
    const company = FILLER_COMPANIES[i % FILLER_COMPANIES.length];
    const title = pick(FILLER_TITLES);
    const applied = i % 6 === 2;
    const maybe = i % 6 === 4;
    // Good jobs start at 70 points, and Maybe holds the ones from 60. Low pay can cost a good job its place.
    const lowPay = maybe && i % 12 === 4;
    const [location, workplace] = lowPay ? FILLER_LOCATIONS[0] : pick(FILLER_LOCATIONS);
    const provider = location.startsWith("Singapore") && rand() < 0.4 ? "careers_future" : pick(FILLER_PROVIDERS);
    const age = Math.round(1 + rand() * 24 * 13);
    const scrapedHoursAgo = i in FOUND_TODAY ? (clock.now.getTime() - Date.parse(clock.today(FOUND_TODAY[i]))) / 3_600_000 : age;
    const unscored = i % 24 === 7;
    const points = Math.round(lowPay ? 70 + rand() * 12 : maybe ? 60 + rand() * 9 : 70 + rand() * 19);
    const lean = Math.round((rand() - 0.5) * 14);
    const resumeScore = unscored ? null : points + lean;
    const dreamScore = unscored ? null : points - lean;
    const slug = company.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const id = `demo-f-${provider}-${(1000 + i).toString()}`;
    const matched = SKILL_POOL.filter(() => rand() < 0.45).slice(0, 5);
    const gaps = GAP_POOL.filter(() => rand() < 0.2).slice(0, 3);
    const asked = [...matched, ...gaps].slice(0, 3);
    const lines = { skills: asked, skillsLine: `Comfortable with ${asked.join(", ")}`, teamLine: null };
    const total = unscored ? null : points;

    const row: DemoJobRow = {
      job_id: id,
      company,
      job_title: title,
      level: title.startsWith("Senior") ? "Senior" : title.includes("Manager") ? "Manager" : "Mid-Senior",
      location,
      description: `## About ${company}\n${company} is hiring a ${title} to help build its web products.\n\n## What you'll do\n- Build and ship features in ${matched.slice(0, 2).join(" and ") || "React"}\n- Work closely with design and product\n- Improve quality, performance and accessibility\n\n## What we're looking for\n- 3+ years of frontend experience\n- Comfortable with ${asked.join(", ") || "modern JavaScript"}\n\n*This is a sample job posting created for Shortlisted's demo mode.*`,
      status: "new",
      is_active: true,
      application_date: null,
      resume_score: resumeScore,
      notes: null,
      scraped_at: clock.hoursAgo(scrapedHoursAgo),
      last_checked: clock.hoursAgo(Math.min(scrapedHoursAgo, 12)),
      job_state: maybe ? "maybe" : "new",
      maybe_reason: maybe ? (lowPay ? LOW_PAY : MAYBE_REASONS[i % MAYBE_REASONS.length]) : null,
      resume_score_stage: "initial",
      is_interested: LIKED.has(i) ? true : !maybe && !unscored && rand() < 0.12 ? false : null,
      customized_resume_id: null,
      provider,
      posted_at: clock.hoursAgo(scrapedHoursAgo + Math.round(rand() * 48)),
      follow_up_at: null,
      next_event_at: null,
      next_event_label: null,
      status_history: [],
      salary_min: lowPay ? 6500 : null,
      salary_max: lowPay ? 8000 : null,
      salary_currency: lowPay ? "SGD" : null,
      salary_period: lowPay ? "month" : null,
      workplace_type: workplace,
      dream_score: dreamScore,
      total_score: total,
      score_breakdown:
        resumeScore == null
          ? null
          : {
              ...(dreamScore != null ? wantParts(dreamScore, title, lines, lowPay ? [{ limit: SALARY_LIMIT, status: "broken", quote: null }] : []) : {}),
              matched_skills: matched,
              skill_gaps: gaps,
              key_strengths: ["Strong React and TypeScript background"],
              red_flags: [],
              actionable_advice: "Highlight the dashboard and design-system work that matches this role.",
            },
      application_url: applicationUrl(provider, slug, id),
      snoozed_until: null,
      last_surfaced_at: null,
      application_steps: [],
      application_outcome: null,
      score_attempts: resumeScore == null ? 0 : 1,
      last_score_error: null,
      scored_at: resumeScore == null ? null : clock.hoursAgo(Math.max(1, scrapedHoursAgo - 1)),
    };

    // Every sixth job is a past application, spread over the last four weeks (for analytics).
    if (applied) {
      const daysAgo = 3 + ((i * 5) % 26);
      const appliedAt = clock.daysAgo(daysAgo, 2 + (i % 8));
      const outcome = i % 4 === 0 ? "rejected" : i % 4 === 1 ? "no_response" : "applied";
      row.status = outcome;
      row.is_interested = true;
      row.application_date = appliedAt;
      row.scraped_at = clock.daysAgo(daysAgo + 1);
      row.status_history =
        outcome === "applied"
          ? [{ from: "new", to: "applied", at: appliedAt }]
          : [
              { from: "new", to: "applied", at: appliedAt },
              { from: "applied", to: outcome, at: clock.daysAgo(Math.max(1, daysAgo - 7)) },
            ];
      if (outcome !== "applied") {
        row.application_outcome = { reasons: outcome === "rejected" ? ["Went with another candidate"] : ["No reply"], closed_at: clock.daysAgo(Math.max(1, daysAgo - 7)) };
      }
    }
    rows.push(row);
  }
  // A few listings that have closed since they were found.
  for (const row of rows.slice(-3)) {
    if (row.status === "new" && row.job_state === "new") {
      row.job_state = "expired";
      row.is_active = false;
    }
  }
  return rows;
}
