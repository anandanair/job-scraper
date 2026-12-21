import type { CompanyDossier, CompanyPulseData, HiringSnapshot } from "@/types";
import type { DemoClock } from "./clock";

/**
 * Fictional companies for the demo. Ratings, reviews, news and discussions are invented and
 * belong to no real business. Links point to example.com.
 */
export interface DemoCompany {
  name: string;
  slug: string;
  industry: string;
  size_band: string;
  headquarters: string;
  rating: number;
  reviews: number;
  culture: string;
  pros: string[];
  cons: string[];
  redFlags: string[];
  events: string[];
  engineering: string;
  angles: string[];
  hooks: string[];
  openRoles: number;
  departments: Array<{ name: string; count: number }>;
}

export const DEMO_COMPANIES: DemoCompany[] = [
  {
    name: "Harborline Pay",
    slug: "harborlinepay",
    industry: "Fintech · Payments",
    size_band: "501-1000",
    headquarters: "Singapore",
    rating: 4.3,
    reviews: 412,
    culture:
      "Engineers describe a calm, well-run payments company with strong code review and clear on-call rotations. Reviews praise flexible hybrid work and good mentoring; some mention slow cross-team decisions.",
    pros: ["Strong engineering standards and code review", "Hybrid work that is respected", "Good mentoring for senior ICs"],
    cons: ["Decisions across teams can be slow", "Compliance reviews add friction to releases"],
    redFlags: [],
    events: ["Launched merchant instant payouts in three new markets", "Opened a second engineering hub in Kuala Lumpur"],
    engineering:
      "React and TypeScript across all web apps, a shared design system, Playwright for checkout tests and weekly releases behind feature flags.",
    angles: ["How the dashboard team measures merchant success", "Ownership of the design system across teams"],
    hooks: ["Their recent instant-payouts launch", "The public design-system changelog"],
    openRoles: 38,
    departments: [
      { name: "Engineering", count: 21 },
      { name: "Product", count: 6 },
      { name: "Risk & Compliance", count: 5 },
    ],
  },
  {
    name: "Quillstack",
    slug: "quillstack",
    industry: "Developer Tools",
    size_band: "51-200",
    headquarters: "Remote (US)",
    rating: 4.6,
    reviews: 87,
    culture:
      "A remote-first docs-platform startup known for written communication and small autonomous teams. Reviewers love the product focus; a few note fast pace and thin process.",
    pros: ["Remote-first with async habits", "High ownership", "Strong product taste"],
    cons: ["Fast pace", "Limited structure for career growth"],
    redFlags: [],
    events: ["Raised a Series B", "Released real-time collaborative editing"],
    engineering: "TypeScript monorepo, React with a custom editor built on ProseMirror-style primitives, heavy investment in performance.",
    angles: ["Collaborative editing performance", "How they keep async decisions moving"],
    hooks: ["The real-time editing launch post"],
    openRoles: 14,
    departments: [
      { name: "Engineering", count: 9 },
      { name: "Design", count: 2 },
    ],
  },
  {
    name: "Cinderloop",
    slug: "cinderloop",
    industry: "Design Collaboration",
    size_band: "201-500",
    headquarters: "Remote (Global)",
    rating: 4.1,
    reviews: 156,
    culture: "Product-led design tool with a strong craft culture. Reviews mention great colleagues and occasional reorgs.",
    pros: ["Craft-focused teams", "Generous learning budget"],
    cons: ["Two reorganisations in 18 months"],
    redFlags: ["Several reviews mention shifting priorities after reorganisations"],
    events: ["Shipped a multiplayer canvas", "New VP of Engineering joined"],
    engineering: "Canvas rendering with WebGL, React UI shell, Rust compiled to WebAssembly for heavy operations.",
    angles: ["Rendering performance on large files", "How design and engineering pair"],
    hooks: ["The multiplayer canvas release"],
    openRoles: 22,
    departments: [{ name: "Engineering", count: 13 }],
  },
  {
    name: "Tidewater Labs",
    slug: "tidewaterlabs",
    industry: "Climate Data",
    size_band: "51-200",
    headquarters: "Remote (EU)",
    rating: 4.4,
    reviews: 64,
    culture: "Mission-driven climate analytics company with thoughtful managers and steady hours.",
    pros: ["Meaningful mission", "Sustainable pace"],
    cons: ["Salaries below big-tech levels"],
    redFlags: [],
    events: ["Published an open dataset of coastal flood risk"],
    engineering: "React, D3 and Mapbox-style map rendering on top of a Python data platform.",
    angles: ["Visualising uncertainty in climate data"],
    hooks: ["Their open flood-risk dataset"],
    openRoles: 9,
    departments: [{ name: "Engineering", count: 5 }],
  },
  {
    name: "Fernway Learning",
    slug: "fernwaylearning",
    industry: "Education Technology",
    size_band: "201-500",
    headquarters: "Singapore",
    rating: 3.9,
    reviews: 203,
    culture: "Friendly edtech company with long-tenured staff. Reviews praise work-life balance and mention slower tech modernisation.",
    pros: ["Work-life balance", "Supportive managers"],
    cons: ["Legacy code in older products", "Slower promotions"],
    redFlags: [],
    events: ["Signed a partnership with three polytechnics"],
    engineering: "Moving from AngularJS to React; Node.js services; strong QA team.",
    angles: ["The AngularJS to React migration plan"],
    hooks: ["The polytechnic partnership"],
    openRoles: 17,
    departments: [{ name: "Engineering", count: 8 }],
  },
  {
    name: "Brightwell Health",
    slug: "brightwellhealth",
    industry: "Health Technology",
    size_band: "1001-5000",
    headquarters: "Boston, MA",
    rating: 3.8,
    reviews: 640,
    culture: "Large healthtech company with solid benefits. Reviews describe careful, compliance-heavy delivery.",
    pros: ["Benefits", "Stable company"],
    cons: ["Compliance slows releases", "Large-company process"],
    redFlags: ["Some reviews mention long hiring processes (6+ rounds)"],
    events: ["Rolled out a new patient portal"],
    engineering: "React with a large shared component library, strict accessibility requirements, monthly releases.",
    angles: ["Accessibility in patient-facing tools"],
    hooks: ["The new patient portal"],
    openRoles: 54,
    departments: [{ name: "Engineering", count: 25 }],
  },
  {
    name: "Northpeak Logistics",
    slug: "northpeaklogistics",
    industry: "Logistics Software",
    size_band: "201-500",
    headquarters: "Singapore",
    rating: 4.0,
    reviews: 118,
    culture: "Practical B2B team building fleet and warehouse software; hands-on leadership.",
    pros: ["Real customer impact", "Hands-on leaders"],
    cons: ["Occasional crunch before big customer launches"],
    redFlags: [],
    events: ["Expanded into Vietnam"],
    engineering: "Next.js front end, GraphQL gateway, real-time tracking with WebSockets.",
    angles: ["Real-time fleet tracking UI"],
    hooks: ["The Vietnam expansion"],
    openRoles: 12,
    departments: [{ name: "Engineering", count: 7 }],
  },
  {
    name: "Pebblewise",
    slug: "pebblewise",
    industry: "Personal Finance",
    size_band: "51-200",
    headquarters: "Remote (APAC)",
    rating: 4.5,
    reviews: 73,
    culture: "Small, design-minded team behind a budgeting app. Reviews mention trust and transparency.",
    pros: ["Transparent leadership", "Design-minded"],
    cons: ["Small team means wide scope"],
    redFlags: [],
    events: ["Reached 1 million users"],
    engineering: "React Native and React web sharing a TypeScript core; strong testing culture.",
    angles: ["Sharing code between web and mobile"],
    hooks: ["The 1 million users milestone"],
    openRoles: 6,
    departments: [{ name: "Engineering", count: 4 }],
  },
  {
    name: "Sablecrest Security",
    slug: "sablecrestsecurity",
    industry: "Security Software",
    size_band: "201-500",
    headquarters: "New York, NY",
    rating: 4.2,
    reviews: 190,
    culture: "Security company with high standards and good pay; reviews mention intense but fair on-call.",
    pros: ["Competitive pay", "Smart colleagues"],
    cons: ["Demanding on-call"],
    redFlags: [],
    events: ["Launched a self-serve plan for small teams"],
    engineering: "React dashboards over large event streams; heavy use of virtualised tables.",
    angles: ["Making dense security data readable"],
    hooks: ["The new self-serve plan"],
    openRoles: 19,
    departments: [{ name: "Engineering", count: 11 }],
  },
  {
    name: "Orbital Kitchen",
    slug: "orbitalkitchen",
    industry: "Food Delivery",
    size_band: "1001-5000",
    headquarters: "San Francisco, CA",
    rating: 3.4,
    reviews: 880,
    culture: "Fast-moving marketplace. Reviews are mixed: exciting scale, frequent priority changes.",
    pros: ["Scale", "Fast learning"],
    cons: ["Frequent priority changes", "Long hours during launches"],
    redFlags: ["Layoffs reported in the last 12 months"],
    events: ["Restructured the consumer apps team"],
    engineering: "Micro-frontends in React; large experimentation platform.",
    angles: ["Experimentation at scale"],
    hooks: ["Their experimentation platform talk"],
    openRoles: 31,
    departments: [{ name: "Engineering", count: 15 }],
  },
  {
    name: "Larkspur Commerce",
    slug: "larkspurcommerce",
    industry: "E-commerce Platform",
    size_band: "501-1000",
    headquarters: "Singapore",
    rating: 4.1,
    reviews: 305,
    culture: "Growing commerce platform with a strong platform-engineering group.",
    pros: ["Platform investment", "Clear career ladder"],
    cons: ["Busy peak seasons"],
    redFlags: [],
    events: ["Launched a headless storefront kit"],
    engineering: "Next.js storefront kit, design tokens, Turborepo monorepo.",
    angles: ["Developer experience for storefront builders"],
    hooks: ["The headless storefront kit"],
    openRoles: 26,
    departments: [{ name: "Engineering", count: 14 }],
  },
  {
    name: "Vantafield Robotics",
    slug: "vantafieldrobotics",
    industry: "Robotics",
    size_band: "201-500",
    headquarters: "Austin, TX",
    rating: 4.0,
    reviews: 96,
    culture: "Hardware and software teams working closely; reviews mention interesting problems and busy hardware deadlines.",
    pros: ["Interesting problems", "Cross-discipline work"],
    cons: ["Hardware deadlines drive schedules"],
    redFlags: [],
    events: ["Deployed warehouse robots with two new customers"],
    engineering: "React fleet console with real-time 3D views; TypeScript and WebSockets.",
    angles: ["Real-time robot fleet monitoring"],
    hooks: ["The new warehouse deployments"],
    openRoles: 11,
    departments: [{ name: "Engineering", count: 6 }],
  },
];

export function companyBySlug(slug: string): DemoCompany {
  const found = DEMO_COMPANIES.find((c) => c.slug === slug);
  if (!found) throw new Error(`Unknown demo company: ${slug}`);
  return found;
}

/** A company_profiles row (cache key = lower-cased clean name, as lib/company-intel.ts uses). */
export function buildCompanyProfileRow(c: DemoCompany, clock: DemoClock, cacheKey: string) {
  const news = c.events.map((title, i) => ({
    id: `${c.slug}-news-${i}`,
    source: "news" as const,
    title,
    url: `https://news.example.com/${c.slug}/${i}`,
    snippet: `${c.name}: ${title.toLowerCase()}.`,
    published_at: clock.daysAgo(3 + i * 6),
  }));
  const pulse: CompanyPulseData = {
    news,
    hn_stories: [
      {
        id: `${c.slug}-hn-0`,
        source: "hackernews",
        title: `Show HN: How ${c.name} rebuilt its web app`,
        url: `https://forum.example.com/${c.slug}`,
        snippet: "Engineers discuss the rewrite, performance numbers and lessons learned.",
        published_at: clock.daysAgo(9),
        points: 142,
        comments_count: 58,
      },
    ],
    reddit_threads: [
      {
        id: `${c.slug}-reddit-0`,
        source: "reddit",
        title: `Anyone interviewed at ${c.name} recently?`,
        url: `https://community.example.com/${c.slug}/interviews`,
        snippet: "Candidates share their interview experience: friendly process, practical coding round.",
        published_at: clock.daysAgo(14),
        subreddit: "cscareerquestions",
        comments_count: 23,
        top_comment: {
          author: "sample_user",
          text: "Process was well organised. The take-home was short and relevant to the job.",
          score: 31,
        },
      },
    ],
    github_activity: null,
    risk_signals: c.redFlags,
    entity_confidence: "web_only",
  };
  const hiring: HiringSnapshot = {
    provider: "greenhouse",
    board_url: `https://careers.example.com/${c.slug}`,
    total_open_roles: c.openRoles,
    top_departments: c.departments,
    notable_roles: [
      { title: "Senior Frontend Engineer", location: c.headquarters, url: `https://careers.example.com/${c.slug}/frontend` },
      { title: "Product Designer", location: c.headquarters, url: `https://careers.example.com/${c.slug}/design` },
    ],
    fetched_at: clock.hoursAgo(2),
  };
  const dossier: CompanyDossier = {
    overview: `${c.name} is a ${c.size_band}-person ${c.industry.toLowerCase()} company based in ${c.headquarters}. ${c.culture}`,
    recent_30d_events: c.events,
    culture_pros: c.pros,
    culture_cons: c.cons,
    engineering_reality: c.engineering,
    red_flags: c.redFlags,
    interview_angles: c.angles,
    outreach_hooks: c.hooks,
    generated_at: clock.hoursAgo(2),
  };
  return {
    company_name: cacheKey,
    domain: `${c.slug}.example.com`,
    industry: c.industry,
    size_band: c.size_band,
    headquarters: c.headquarters,
    glassdoor_rating: c.rating,
    glassdoor_reviews_count: c.reviews,
    culture_summary: c.culture,
    source_snippets: [
      { title: `${c.name} reviews`, snippet: c.culture, link: `https://reviews.example.com/${c.slug}` },
      { title: `${c.name} engineering blog`, snippet: c.engineering, link: `https://${c.slug}.example.com/blog` },
    ],
    ticker: null,
    pulse_data: pulse,
    hiring_snapshot: hiring,
    dossier,
    pulse_updated_at: clock.hoursAgo(2),
    deep_updated_at: clock.hoursAgo(2),
    created_at: clock.daysAgo(10),
    updated_at: clock.hoursAgo(2),
  };
}
