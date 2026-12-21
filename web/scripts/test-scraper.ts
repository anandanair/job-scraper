import fs from "fs";
import path from "path";
import assert from "node:assert/strict";
import dotenv from "dotenv";

const webEnv = path.resolve(process.cwd(), ".env.local");
const rootEnv = path.resolve(process.cwd(), "..", ".env");
if (fs.existsSync(webEnv)) dotenv.config({ path: webEnv });
if (fs.existsSync(rootEnv)) dotenv.config({ path: rootEnv });

import { createSupabaseStaticClient } from "../src/utils/supabase/server";
import {
  convertHtmlToMarkdown,
  processCareersFutureQuery,
  processLinkedInQuery,
  mergeLinkedInCandidates,
  scoreCandidatesDeterministically,
  triageLinkedInCandidates,
  isDuplicateJob,
  makeCompanyTitleKey,
  DEFAULT_CAREERS_FUTURE_CONFIG,
  DEFAULT_LINKEDIN_CONFIG,
} from "../src/lib/scraper";
import type { DreamJobProfile, Resume } from "../src/types";

async function runSmartFunnelUnitTests() {
  console.log("▶ [Unit Tests] Running LinkedIn Smart Funnel & Hybrid Triage unit suite...");

  const mockResume: Resume = {
    id: "res-1",
    name: "Alex Tan",
    email: "alex@example.com",
    created_at: "2026-01-01T00:00:00Z",
    phone: "",
    location: "Singapore",
    summary: "Senior Full Stack Engineer specializing in React, TypeScript, and Node.js.",
    skills: ["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL"],
    education: [],
    experience: [
      {
        job_title: "Senior Full Stack Engineer",
        company: "Acme Tech",
        location: "Singapore",
        start_date: "2022-01",
        end_date: "Present",
        technologies: ["React", "TypeScript", "Node.js"],
        description: null,
      },
    ],
    projects: [],
    certifications: [],
    languages: ["English"],
    links: { linkedin: null, github: null, portfolio: null },
    parsed_at: "2026-01-01T00:00:00Z",
  };

  const mockProfile: DreamJobProfile = {
    target_titles: [],
    target_seniorities: ["mid", "senior"],
    workplace_models: ["remote", "hybrid"],
    favorite_tech_stack: ["TypeScript", "React"],
    dealbreaker_tech_stack: ["PHP", "COBOL"],
    blacklisted_companies: ["SpamStaffing Pte Ltd"],
  };

  const queries = ["Full Stack Engineer", "Frontend Developer", "Solutions Architect"];

  // 1. Cross-query merge & dedup
  const mergedResult = mergeLinkedInCandidates(
    [
      {
        query: "Full Stack Engineer",
        queryIndex: 0,
        candidates: [
          { job_id: "101", job_title: "Senior Full Stack Software Engineer", company: "Stripe", location: "Singapore" },
          { job_id: "102", job_title: "Technical Recruiter", company: "TalentCo", location: "Singapore" },
          { job_id: "103", job_title: "Software Engineer Intern", company: "Grab", location: "Singapore" },
          { job_id: "104", job_title: "Senior Full Stack Engineer", company: "SpamStaffing Pte Ltd", location: "Singapore" },
          { job_id: "999", job_title: "Already Saved Role", company: "ExistingCo", location: "Singapore" },
        ],
      },
      {
        query: "Frontend Developer",
        queryIndex: 1,
        candidates: [
          { job_id: "101", job_title: "Senior Full Stack Software Engineer", company: "Stripe", location: "Singapore" },
          { job_id: "105", job_title: "Senior Frontend Engineer (React)", company: "Figma", location: "Singapore" },
          { job_id: "106", job_title: "Senior PHP Developer", company: "LegacyWeb", location: "Singapore" },
          { job_id: "107", job_title: "Mechanical Engineer", company: "AeroCorp", location: "Singapore" },
        ],
      },
      {
        query: "Solutions Architect",
        queryIndex: 2,
        candidates: [
          { job_id: "108", job_title: "Solutions Architect", company: "CloudScale", location: "Singapore" },
        ],
      },
    ],
    new Set(["999"]),
    new Set()
  );

  assert.equal(mergedResult.discoveredRaw, 10, "Should count all raw Phase 1 cards");
  assert.equal(mergedResult.skippedAlreadyInDb, 1, "Should skip existing job_id 999");
  const stripe = mergedResult.merged.find((c) => c.job_id === "101");
  assert.ok(stripe, "Merged pool should contain job 101");
  assert.deepEqual(
    stripe.matchedQueries,
    ["Full Stack Engineer", "Frontend Developer"],
    "Should track cross-query hits for job 101"
  );
  assert.equal(stripe.bestQueryIndex, 0, "Should preserve highest-priority query index");

  // 2. Deterministic scoring & hard filters
  const scored = scoreCandidatesDeterministically(mergedResult.merged, {
    queries,
    baseResume: mockResume,
    dreamJobProfile: mockProfile,
    strictness: "balanced",
  });

  const byId = new Map(scored.map((c) => [c.job_id, c]));
  assert.equal(byId.get("104")?.hardRejected, true, "Blacklisted company must be hard-rejected");
  assert.equal(byId.get("103")?.hardRejected, true, "Intern role must be hard-rejected when not targeted");
  assert.equal(byId.get("106")?.hardRejected, true, "Dealbreaker tech (PHP) in title must be hard-rejected");
  assert.equal(byId.get("102")?.passed, false, "Body-only false positive (Technical Recruiter) must fail");
  assert.equal(byId.get("107")?.passed, false, "Generic Engineer domain mismatch (Mechanical Engineer) must fail");
  assert.equal(byId.get("101")?.passed, true, "Multi-query exact match must pass");
  assert.equal(byId.get("105")?.passed, true, "Frontend Engineer (React) must pass");
  assert.equal(byId.get("108")?.passed, true, "Career-pivot query (Solutions Architect) must pass via query-anchoring");

  // 3. Query-safe seniority: explicitly querying Engineering Manager should NOT hard-reject manager/lead roles
  const mgrMerged = mergeLinkedInCandidates(
    [
      {
        query: "Engineering Manager",
        queryIndex: 0,
        candidates: [
          { job_id: "201", job_title: "Engineering Manager", company: "Airwallex", location: "Singapore" },
        ],
      },
    ],
    new Set(),
    new Set()
  );
  const mgrScored = scoreCandidatesDeterministically(mgrMerged.merged, {
    queries: ["Engineering Manager"],
    baseResume: mockResume,
    dreamJobProfile: mockProfile,
    strictness: "balanced",
  });
  assert.equal(mgrScored[0]?.hardRejected, false, "Explicitly queried Engineering Manager must not be hard-rejected");
  assert.equal(mgrScored[0]?.passed, true, "Explicitly queried Engineering Manager must pass");

  // 4. Real-world edge cases from live run: don't miss Application Support; filter Distinguished & Hardware/Service Support
  const supportQueries = [
    "Product Support Engineer",
    "Technical Solutions Engineer",
    "Internal Tools Engineer",
    "Full Stack Developer",
    "IT Lead Support",
  ];
  const realWorldMerged = mergeLinkedInCandidates(
    [
      {
        query: "Product Support Engineer",
        queryIndex: 0,
        candidates: [
          { job_id: "401", job_title: "Application Support Engineer (Linux)", company: "PeopleLogic", location: "Singapore" },
          { job_id: "402", job_title: "Hardware Support Engineer", company: "LionsBot", location: "Singapore" },
          { job_id: "403", job_title: "Service Support Engineer", company: "Miltenyi Biotec", location: "Singapore" },
        ],
      },
      {
        query: "Technical Solutions Engineer",
        queryIndex: 1,
        candidates: [
          { job_id: "404", job_title: "Distinguished Forward Deployed Engineer", company: "Salesforce", location: "Singapore" },
        ],
      },
      {
        query: "Full Stack Developer",
        queryIndex: 3,
        candidates: [
          { job_id: "404", job_title: "Distinguished Forward Deployed Engineer", company: "Salesforce", location: "Singapore" },
        ],
      },
    ],
    new Set(),
    new Set()
  );
  const realWorldScored = scoreCandidatesDeterministically(realWorldMerged.merged, {
    queries: supportQueries,
    baseResume: mockResume,
    dreamJobProfile: mockProfile,
    strictness: "balanced",
  });
  const realWorldById = new Map(realWorldScored.map((c) => [c.job_id, c]));
  assert.equal(realWorldById.get("401")?.passed, true, "Application Support Engineer (Linux) must pass and not be missed");
  assert.equal(realWorldById.get("402")?.passed, false, "Hardware Support Engineer must be filtered out");
  assert.equal(realWorldById.get("403")?.passed, false, "Generic Service Support Engineer must be filtered out");
  assert.equal(realWorldById.get("404")?.hardRejected, true, "Distinguished Forward Deployed Engineer must be hard-rejected as executive-tier");

  // 5. Cold-start (no baseResume) + Strict Quality Floor (returns fewer than cap without padding)
  const coldStartRes = await triageLinkedInCandidates({
    batches: [
      {
        query: "Full Stack Engineer",
        queryIndex: 0,
        candidates: [
          { job_id: "301", job_title: "Full Stack Engineer", company: "Alpha", location: "Singapore" },
          { job_id: "302", job_title: "Account Executive", company: "Beta", location: "Singapore" },
          { job_id: "303", job_title: "HR Recruiter", company: "Gamma", location: "Singapore" },
        ],
      },
    ],
    queries: ["Full Stack Engineer"],
    existingIds: new Set(),
    companyTitleKeys: new Set(),
    baseResume: null,
    dreamJobProfile: null,
    strictness: "balanced",
    useLlmTriage: false,
  });
  assert.equal(coldStartRes.winners.length, 1, "Strict quality floor should return only 1 qualifying job out of 3");
  assert.equal(coldStartRes.winners[0].job_id, "301");
  assert.equal(coldStartRes.rejectedBelowFloor, 2);
  assert.equal(coldStartRes.llmTriageUsed, false);

  // 6. IDs-only Hybrid LLM triage: keeps ALL non-hard-rejected candidates & filters directly by LLM keep IDs
  const llmMockRes = await triageLinkedInCandidates({
    batches: [
      {
        query: "Product Support Engineer",
        queryIndex: 0,
        candidates: [
          { job_id: "501", job_title: "Technical Customer Success Engineer", company: "Vercel", location: "Singapore" },
          { job_id: "502", job_title: "Service Support Engineer", company: "Miltenyi Biotec", location: "Singapore" },
          { job_id: "503", job_title: "Full Stack Developer", company: "Stripe", location: "Singapore" },
        ],
      },
    ],
    queries: ["Product Support Engineer", "Full Stack Developer"],
    existingIds: new Set(),
    companyTitleKeys: new Set(),
    baseResume: mockResume,
    dreamJobProfile: mockProfile,
    strictness: "balanced",
    useLlmTriage: true,
    llmTriager: async (candidates) => {
      assert.equal(candidates.length, 3, "Should evaluate all non-hard-rejected candidates without gray-zone cut");
      return ["503", "501"];
    },
  });
  assert.equal(llmMockRes.llmTriageUsed, true);
  assert.deepEqual(
    llmMockRes.winners.map((w) => w.job_id),
    ["503", "501"],
    "Should keep and order only LLM-selected IDs"
  );
  assert.equal(llmMockRes.rejectedBelowFloor, 1, "Non-kept ID 502 should be rejected");

  // 4. Shared deduplication helper (RemoteOK / Direct ATS / LinkedIn consistency)
  const dedupCache = {
    existingIds: new Set(["remoteok_12345", "gh_stripe_999"]),
    companyTitleKeys: new Set([makeCompanyTitleKey("Acme Corp", "Full Stack Engineer")]),
  };
  assert.equal(isDuplicateJob("remoteok_12345", "Other", "Other", dedupCache), true, "Should match existing job_id");
  assert.equal(isDuplicateJob("remoteok_99999", "  acme corp ", "full stack engineer ", dedupCache), true, "Should match normalized company:::title");
  assert.equal(isDuplicateJob("remoteok_99999", "NewCo", "Backend Engineer", dedupCache), false, "Should allow unseen job");

  console.log("✓ [Unit Tests] All LinkedIn Smart Funnel assertions PASSED!\n");
}

async function runDiagnostics() {
  console.log("================================================================");
  console.log("          Shortlisted Scraper Diagnostics & Parity Suite           ");
  console.log("================================================================\n");

  const args = process.argv.slice(2);
  const unitOnly = args.includes("--unit");
  const testLlmTriage = args.includes("--test-llm-triage");

  await runSmartFunnelUnitTests();

  if (testLlmTriage) {
    console.log("▶ [Live LLM Triage Test] Testing active app_settings LLM provider with IDs-only triage...");
    const { loadScraperSettings, loadBaseResumeForScraper } = await import("../src/lib/scraper");
    const supabase = createSupabaseStaticClient();
    const settings = await loadScraperSettings(supabase);
    const baseResume = await loadBaseResumeForScraper(supabase);
    const queries =
      settings.linkedinQueries.length > 0
        ? settings.linkedinQueries
        : ["Product Support Engineer", "Technical Solutions Engineer", "Full Stack Developer"];

    const startedAt = Date.now();
    const liveRes = await triageLinkedInCandidates({
      batches: [
        {
          query: queries[0],
          queryIndex: 0,
          candidates: [
            { job_id: "t01", job_title: "Full Stack Developer - Singapore", company: "COVA", location: "Singapore" },
            { job_id: "t02", job_title: "Application Support Engineer (Linux)", company: "PeopleLogic", location: "Singapore" },
            { job_id: "t03", job_title: "Hardware Support Engineer", company: "LionsBot International", location: "Singapore" },
            { job_id: "t04", job_title: "Service Support Engineer", company: "Miltenyi Biotec", location: "Singapore" },
            { job_id: "t05", job_title: "Forward Deployed Engineer", company: "Sea", location: "Singapore" },
            { job_id: "t06", job_title: "Technical Recruiter", company: "TalentCo", location: "Singapore" },
            { job_id: "t07", job_title: "Account Executive", company: "SaaSCo", location: "Singapore" },
            { job_id: "t08", job_title: "Solutions Architect", company: "Databricks", location: "Singapore" },
            { job_id: "t09", job_title: "Senior Support Engineer - Singapore", company: "OpenAI", location: "Singapore" },
            { job_id: "t10", job_title: "Support Engineer, GPU Infrastructure", company: "Hydra Host", location: "Singapore" },
            { job_id: "t11", job_title: "Forward Deployed Engineer, Triage", company: "AssemblyAI", location: "Singapore" },
            { job_id: "t12", job_title: "Principal Engineer, Production Support - TV Studios & OB", company: "Mediacorp Pte Ltd", location: "Singapore" },
            { job_id: "t13", job_title: "Technical Support Engineer - Singapore", company: "Solace", location: "Singapore" },
            { job_id: "t14", job_title: "L1 Production Engineer", company: "Dymon Asia Capital", location: "Singapore" },
            { job_id: "t15", job_title: "Lead Engineer (L2 Production Support)", company: "NETS", location: "Singapore" },
            { job_id: "t16", job_title: "Customer Services Engineer", company: "Malvern Panalytical", location: "Singapore" },
            { job_id: "t17", job_title: "Full Stack Engineer (Java, React)", company: "Kris Infotech", location: "Singapore" },
            { job_id: "t18", job_title: "Electronic Trading Support Specialist", company: "Virtu Financial", location: "Singapore" },
          ],
        },
      ],
      queries,
      existingIds: new Set(),
      companyTitleKeys: new Set(),
      baseResume,
      dreamJobProfile: settings.dreamJobProfile,
      strictness: settings.linkedinConfig.relevanceStrictness || "balanced",
      useLlmTriage: true,
    });
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(2);
    console.log(`✓ Live LLM Triage (18 candidates) finished in ${elapsed}s | llmTriageUsed=${liveRes.llmTriageUsed}`);
    console.log("  Kept:", liveRes.winners.map((w) => `${w.job_id} (${w.job_title})`).join(", ") || "none");
    console.log("  Rejected:", liveRes.sampleRejections.map((r) => `${r.job_id} (${r.job_title} -> ${r.reason})`).join("; "));
    if (!liveRes.llmTriageUsed) {
      throw new Error("Live LLM triage fell back to deterministic scoring instead of using the configured LLM.");
    }
    return;
  }

  // Test 1: HTML-to-Markdown Verification
  console.log("▶ [Test 1] Testing HTML to Markdown fidelity...");
  const sampleHtml = `
    <div class="description">
      <h1>Frontend Engineer</h1>
      <p>We are looking for a <strong>Senior React Developer</strong> with:</p>
      <ul>
        <li>5+ years of TypeScript experience</li>
        <li>Deep understanding of Next.js</li>
      </ul>
      <script>console.log("bad script");</script>
      <style>.bad { color: red; }</style>
    </div>
  `;
  const markdown = convertHtmlToMarkdown(sampleHtml);
  console.log("Output Markdown preview:\n---\n" + markdown + "\n---");

  if (
    markdown.includes("bad script") ||
    markdown.includes(".bad") ||
    !markdown.includes("Senior React Developer") ||
    !markdown.includes("- 5+ years")
  ) {
    console.error("✗ Test 1 FAILED: Markdown conversion contains unwanted artifacts or missing content.");
    process.exitCode = 1;
  } else {
    console.log("✓ Test 1 PASSED: Clean Markdown produced, script/style stripped.\n");
  }

  if (unitOnly) {
    console.log("================================================================");
    console.log("Unit-only diagnostics finished.");
    console.log("================================================================");
    return;
  }

  // Parse command line arguments for optional live API test
  const sourceArg = args.find((_, i) => args[i - 1] === "--source");
  const queryArg = args.find((_, i) => args[i - 1] === "--query") || "Software Engineer";
  const limitArg = parseInt(args.find((_, i) => args[i - 1] === "--limit") || "1", 10);
  const locationArg = args.find((_, i) => args[i - 1] === "--location");

  const supabase = createSupabaseStaticClient();
  let testLocation = locationArg;
  if (!testLocation && supabase) {
    try {
      const { data: s } = await supabase.from("app_settings").select("linkedin_location").limit(1).maybeSingle();
      if (s?.linkedin_location) testLocation = s.linkedin_location;
    } catch {}
  }
  if (!testLocation) testLocation = "Singapore";

  // Test 2: CareersFuture
  if (!sourceArg || sourceArg === "all" || sourceArg === "careers_future") {
    console.log(`▶ [Test 2] Testing CareersFuture Live Query (Query: "${queryArg}", Limit: ${limitArg})...`);
    try {
      const cfJobs = await processCareersFutureQuery(
        queryArg,
        supabase,
        DEFAULT_CAREERS_FUTURE_CONFIG,
        limitArg
      );
      console.log(`✓ Test 2 Completed: Fetched ${cfJobs.length} job(s) from CareersFuture.`);
      if (cfJobs.length > 0) {
        const job = cfJobs[0];
        console.log(`  Sample Job ID: ${job.job_id}`);
        console.log(`  Title: ${job.job_title}`);
        console.log(`  Company: ${job.company}`);
        console.log(`  Level: ${job.level}`);
        console.log(`  Description snippet: ${job.description?.slice(0, 150)}...`);
      }
    } catch (err) {
      console.error("✗ Test 2 Encountered error:", err);
    }
    console.log("");
  }

  // Test 3: LinkedIn
  if (!sourceArg || sourceArg === "all" || sourceArg === "linkedin") {
    console.log(`▶ [Test 3] Testing LinkedIn Guest Query (Query: "${queryArg}", Limit: ${limitArg})...`);
    try {
      const linkedInConfig = {
        ...DEFAULT_LINKEDIN_CONFIG,
        detailFetchMinDelay: 2.0, // Reduced for diagnostic testing
        detailFetchMaxDelay: 4.0,
      };

      const liResult = await processLinkedInQuery(
        queryArg,
        testLocation,
        supabase,
        linkedInConfig,
        limitArg
      );
      const liJobs = liResult.jobs;
      console.log(`✓ Test 3 Completed: Fetched ${liJobs.length} job(s) from LinkedIn.`);
      if (liResult.blocked) {
        console.log(`  LinkedIn stopped early (${liResult.blocked.reason}): ${liResult.blocked.message}`);
      }
      if (liJobs.length > 0) {
        const job = liJobs[0];
        console.log(`  Sample Job ID: ${job.job_id}`);
        console.log(`  Title: ${job.job_title}`);
        console.log(`  Company: ${job.company}`);
        console.log(`  Level: ${job.level}`);
        console.log(`  Posted: ${job.posted_at}`);
        console.log(`  Description snippet: ${job.description?.slice(0, 150)}...`);
      }
    } catch (err) {
      console.error("✗ Test 3 Encountered error:", err);
    }
    console.log("");
  }

  console.log("================================================================");
  console.log("Diagnostics finished.");
  console.log("================================================================\n");
}

runDiagnostics().catch((err) => {
  console.error(err);
  // Non-zero exit so CI and scripts notice failed diagnostics (previously always exited 0).
  process.exit(1);
});
