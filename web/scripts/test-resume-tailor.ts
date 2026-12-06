import fs from "fs";
import path from "path";
import assert from "node:assert/strict";
import dotenv from "dotenv";

const webEnv = path.resolve(process.cwd(), ".env.local");
const rootEnv = path.resolve(process.cwd(), "..", ".env");
if (fs.existsSync(webEnv)) dotenv.config({ path: webEnv });
if (fs.existsSync(rootEnv)) dotenv.config({ path: rootEnv });

import {
  validateAndHealResume,
  auditTailoredResumeGrounding,
  applyDeterministicSafeFallback,
  customizeResumeWithLLM,
} from "../src/lib/llm";
import type { CurationPlan, Resume } from "../src/types";

function buildITSupportFixture(): Resume {
  return {
    id: "base-it-1",
    name: "Jordan Lee",
    email: "jordan@example.com",
    created_at: "2026-01-01T00:00:00Z",
    phone: "",
    location: "Singapore",
    summary:
      "L3 Systems Analyst and Product Support specialist with 5+ years of experience supporting complex web-based applications and healthcare systems. Proven ability to diagnose issues via SQL and code analysis, while building custom automation tools that cut resolution times.",
    skills: [
      "SQL",
      "JavaScript",
      "TypeScript",
      "React",
      "Next.js",
      "Node.js",
      "PostgreSQL",
      "Firebase",
      "REST/SOAP APIs",
      "Dynatrace",
    ],
    education: [],
    experience: [
      {
        job_title: "Systems Analyst",
        company: "MedOps Systems",
        location: "Singapore",
        start_date: "Jul 2025",
        end_date: "Present",
        technologies: ["Next.js", "React", "TypeScript", "Firebase", "REST/SOAP APIs", "SQL"],
        bullets: [
          "Built an internal operations platform (Next.js, React, TypeScript, Firebase) for Tier-3 support across 200+ clinics.",
          "Resolve ~70 escalated incidents monthly via SQL diagnostics and log analysis.",
        ],
        description: null,
      },
      {
        job_title: "L3 Product Support Specialist",
        company: "HealthTech Solutions",
        location: "Singapore",
        start_date: "Jan 2021",
        end_date: "Jun 2025",
        technologies: ["SQL", "REST/SOAP APIs", "Dynatrace", "JavaScript"],
        bullets: [
          "Supported complex web-based healthcare applications and resolved Tier-3 escalations using SQL and code analysis.",
        ],
        description: null,
      },
    ],
    projects: [
      {
        name: "Workflow Automation Suite",
        role: "Creator",
        url: null,
        date: "2025",
        technologies: ["Next.js", "React", "TypeScript", "PostgreSQL", "Node.js"],
        bullets: [
          "Built a full-stack workflow automation platform using Next.js, Node.js, and PostgreSQL.",
        ],
        description: null,
      },
    ],
    certifications: [],
    languages: ["English"],
    links: { linkedin: null, github: null, portfolio: null },
    parsed_at: "2026-01-01T00:00:00Z",
  };
}

function buildHealthcareFixture(): Resume {
  return {
    id: "base-health-1",
    name: "Priya Nair",
    email: "priya@example.com",
    created_at: "2026-01-01T00:00:00Z",
    phone: "",
    location: "Singapore",
    summary:
      "Clinical Ward Coordinator and Medical Assistant with 5+ years of experience supporting inpatient care, patient intake, and scheduling workflows.",
    skills: [
      "Patient Triage",
      "Vital Signs Monitoring",
      "Epic EHR",
      "Clinical Documentation",
      "HIPAA Compliance",
      "Care Coordination",
      "BLS",
    ],
    education: [],
    experience: [
      {
        job_title: "Clinical Ward Coordinator",
        company: "Central General Hospital",
        location: "Singapore",
        start_date: "Aug 2025",
        end_date: "Present",
        technologies: ["Epic EHR", "Care Coordination", "HIPAA Compliance"],
        bullets: [
          "Coordinated inpatient bed turnover and Epic EHR documentation across 35-bed acute care ward.",
        ],
        description: null,
      },
      {
        job_title: "Medical Assistant",
        company: "Harbor Clinic Group",
        location: "Singapore",
        start_date: "Jan 2021",
        end_date: "Jul 2025",
        technologies: ["Patient Triage", "Vital Signs Monitoring", "BLS"],
        bullets: [
          "Performed patient intake, vital signs monitoring, and triage support for 40+ outpatients daily.",
        ],
        description: null,
      },
    ],
    projects: [],
    certifications: [],
    languages: ["English"],
    links: { linkedin: null, github: null, portfolio: null },
    parsed_at: "2026-01-01T00:00:00Z",
  };
}

function buildBankingFixture(): Resume {
  return {
    id: "base-bank-1",
    name: "Marcus Tan",
    email: "marcus@example.com",
    created_at: "2026-01-01T00:00:00Z",
    phone: "",
    location: "Singapore",
    summary:
      "Retail Banking Operations Officer with 6+ years of experience in KYC/AML compliance, account onboarding, and transaction reconciliation.",
    skills: [
      "KYC/AML",
      "Transaction Monitoring",
      "Credit Risk Modeling",
      "Basel III",
      "Financial Statement Analysis",
      "Excel",
      "SQL",
    ],
    education: [],
    experience: [
      {
        job_title: "Senior Banking Operations Officer",
        company: "Pacific Metro Bank",
        location: "Singapore",
        start_date: "Sep 2025",
        end_date: "Present",
        technologies: ["KYC/AML", "Credit Risk Modeling", "Basel III", "SQL"],
        bullets: [
          "Supported corporate credit file reviews, Basel III exposure reporting, and SQL reconciliation.",
        ],
        description: null,
      },
      {
        job_title: "Retail Banking Operations Officer",
        company: "Pacific Metro Bank",
        location: "Singapore",
        start_date: "Jan 2020",
        end_date: "Aug 2025",
        technologies: ["KYC/AML", "Transaction Monitoring", "Excel"],
        bullets: [
          "Executed daily KYC/AML screening and high-value transaction reconciliation with 99.8% SLA compliance.",
        ],
        description: null,
      },
    ],
    projects: [],
    certifications: [],
    languages: ["English"],
    links: { linkedin: null, github: null, portfolio: null },
    parsed_at: "2026-01-01T00:00:00Z",
  };
}

function runDeterministicUnitTests() {
  console.log("▶ [Unit Tests] Running Cross-Domain Resume Tailor Grounding & Guardrails suite...");

  // --- 1. IT Support -> Full Stack Developer - Cloud ---
  const itResume = buildITSupportFixture();
  const itPlan: CurationPlan = {
    verified_primary_identity:
      "L3 Systems Analyst and Product Support Specialist with 5+ years of experience",
    role_fit_type: "adjacent_pivot",
    tenure_vs_stack_boundary: [
      "5+ years in L3 systems analysis and product support",
      "Next.js, React, TypeScript, Firebase used since Jul 2025 and in projects",
    ],
    verified_bridge_keywords: ["React", "Next.js", "TypeScript", "Node.js", "PostgreSQL", "Firebase", "SQL"],
    strategy_summary:
      "L3 Systems Analyst and Product Support Specialist with 5+ years of experience supporting complex web and healthcare applications, while building custom full-stack platforms and automation tools using Next.js, React, TypeScript, Node.js, PostgreSQL, and Firebase.",
    target_role_pain_points: ["Deliver full-stack web features", "Troubleshoot production issues"],
    selected_project_names: ["Workflow Automation Suite"],
    selected_skills: ["React", "Next.js", "TypeScript", "Node.js", "PostgreSQL", "Firebase", "SQL"],
    missing_skills_acknowledged: ["Kubernetes", "Terraform", "PostgreSQL"],
    experience_guidance: [],
  };
  const itJob = { job_title: "Full Stack Developer - Cloud", company: "Acme Health" };

  const badItRaw = {
    summary:
      "Full Stack Developer with 5+ years of experience building React/Next.js and Node.js applications on Firebase and PostgreSQL, integrating REST/SOAP APIs.",
    skills: ["React", "Next.js", "Kubernetes", "PostgreSQL"],
    experience: itResume.experience,
    projects: itResume.projects,
  };

  const healedBadIt = validateAndHealResume(itResume, badItRaw, itPlan);
  assert.ok(!healedBadIt.skills.includes("Kubernetes"), "Missing skill 'Kubernetes' must be stripped");
  assert.ok(healedBadIt.skills.includes("PostgreSQL"), "Real skill 'PostgreSQL' must NOT be stripped");

  const badItAudit = auditTailoredResumeGrounding(itResume, healedBadIt, itPlan, itJob);
  assert.equal(badItAudit.passed, false);
  const itCodes = new Set(badItAudit.violations.map((v) => v.code));
  assert.ok(itCodes.has("unheld_target_title_claim"));
  assert.ok(itCodes.has("tenure_stack_fusion"));

  const goodItRaw = {
    summary:
      "L3 Systems Analyst and Product Support Specialist with 5+ years of experience supporting complex web-based and healthcare applications, while building custom full-stack platforms and automation tools using Next.js, React, TypeScript, Node.js, PostgreSQL, and Firebase.",
    skills: ["React", "Next.js", "TypeScript", "Node.js", "PostgreSQL", "Firebase", "SQL"],
    experience: itResume.experience,
    projects: itResume.projects,
  };
  const goodItAudit = auditTailoredResumeGrounding(
    itResume,
    validateAndHealResume(itResume, goodItRaw, itPlan),
    itPlan,
    itJob,
  );
  assert.equal(goodItAudit.passed, true, `IT Truthful Bridge failed: ${JSON.stringify(goodItAudit.violations)}`);
  console.log("  ✓ Test 1 passed (IT): Fabricated title & tenure fusion caught; Truthful Bridge passed.");

  // --- 2. Healthcare: Medical Assistant / Ward Coordinator -> Registered Nurse (ICU) ---
  const healthResume = buildHealthcareFixture();
  const healthPlan: CurationPlan = {
    verified_primary_identity:
      "Clinical Ward Coordinator and Medical Assistant with 5+ years of experience",
    role_fit_type: "adjacent_pivot",
    tenure_vs_stack_boundary: [
      "5+ years in outpatient triage, vital signs monitoring, and clinical support",
      "Epic EHR and acute ward care coordination applied since Aug 2025",
    ],
    verified_bridge_keywords: ["Epic EHR", "Patient Triage", "Care Coordination", "HIPAA Compliance", "BLS"],
    strategy_summary:
      "Clinical Ward Coordinator and Medical Assistant with 5+ years of experience in patient triage, vital signs monitoring, and clinical support, while leading acute ward care coordination and Epic EHR workflows.",
    target_role_pain_points: ["Safe acute patient coordination", "Accurate Epic EHR documentation"],
    selected_project_names: [],
    selected_skills: ["Epic EHR", "Patient Triage", "Care Coordination", "HIPAA Compliance", "BLS"],
    missing_skills_acknowledged: ["ACLS", "Ventilator Management"],
    experience_guidance: [],
  };
  const healthJob = { job_title: "Registered Nurse (ICU)", company: "Metro Hospital" };

  const badHealthRaw = {
    summary:
      "Registered Nurse with 5+ years of experience managing Epic EHR documentation and ICU Ventilator Management for critical care patients.",
    skills: ["Epic EHR", "ACLS", "Patient Triage"],
    experience: healthResume.experience,
    projects: [],
  };
  const healedBadHealth = validateAndHealResume(healthResume, badHealthRaw, healthPlan);
  assert.ok(!healedBadHealth.skills.includes("ACLS"), "Missing credential 'ACLS' must be stripped");

  const badHealthAudit = auditTailoredResumeGrounding(healthResume, healedBadHealth, healthPlan, healthJob);
  assert.equal(badHealthAudit.passed, false);
  const healthCodes = new Set(badHealthAudit.violations.map((v) => v.code));
  assert.ok(healthCodes.has("unheld_target_title_claim"), "Should catch unheld 'Registered Nurse' title");
  assert.ok(healthCodes.has("tenure_stack_fusion"), "Should catch 5+ years attributed to Epic EHR");
  assert.ok(healthCodes.has("missing_skill_leak"), "Should catch Ventilator Management leak in summary");

  const goodHealthRaw = {
    summary:
      "Clinical Ward Coordinator and Medical Assistant with 5+ years of experience in patient triage, vital signs monitoring, and clinical operations, while coordinating acute inpatient workflows and Epic EHR documentation.",
    skills: ["Epic EHR", "Patient Triage", "Care Coordination", "HIPAA Compliance", "BLS"],
    experience: healthResume.experience,
    projects: [],
  };
  const goodHealthAudit = auditTailoredResumeGrounding(
    healthResume,
    validateAndHealResume(healthResume, goodHealthRaw, healthPlan),
    healthPlan,
    healthJob,
  );
  assert.equal(goodHealthAudit.passed, true, `Healthcare Truthful Bridge failed: ${JSON.stringify(goodHealthAudit.violations)}`);
  console.log("  ✓ Test 2 passed (Healthcare): Unheld clinical title, Epic tenure inflation, & ACLS/Ventilator leaks caught.");

  // --- 3. Banking & Finance: Banking Ops Officer -> Credit Risk Analyst - Corporate Banking ---
  const bankResume = buildBankingFixture();
  const bankPlan: CurationPlan = {
    verified_primary_identity: "Banking Operations Officer with 6+ years of experience",
    role_fit_type: "adjacent_pivot",
    tenure_vs_stack_boundary: [
      "6+ years in KYC/AML compliance and banking operations",
      "Credit Risk Modeling and Basel III reporting applied since Sep 2025",
    ],
    verified_bridge_keywords: ["KYC/AML", "Credit Risk Modeling", "Basel III", "SQL", "Transaction Monitoring"],
    strategy_summary:
      "Banking Operations Officer with 6+ years of experience in KYC/AML compliance and transaction monitoring, while supporting corporate credit risk modeling and Basel III exposure reporting.",
    target_role_pain_points: ["Corporate credit exposure analysis", "Regulatory compliance"],
    selected_project_names: [],
    selected_skills: ["KYC/AML", "Credit Risk Modeling", "Basel III", "SQL", "Transaction Monitoring"],
    missing_skills_acknowledged: ["SAS", "Moody's RiskCalc"],
    experience_guidance: [],
  };
  const bankJob = { job_title: "Credit Risk Analyst - Corporate Banking", company: "Global Bank" };

  const badBankRaw = {
    summary:
      "Credit Risk Analyst with 6+ years of experience analyzing Credit Risk Modeling and Basel III exposure across corporate portfolios.",
    skills: ["Credit Risk Modeling", "Basel III", "SAS"],
    experience: [
      {
        ...bankResume.experience[0],
        bullets: ["Built corporate PD models in SAS and SQL.", bankResume.experience[0].bullets![0]],
      },
      bankResume.experience[1],
    ],
    projects: [],
  };
  const healedBadBank = validateAndHealResume(bankResume, badBankRaw, bankPlan);
  const badBankAudit = auditTailoredResumeGrounding(bankResume, healedBadBank, bankPlan, bankJob);
  assert.equal(badBankAudit.passed, false);
  const bankCodes = new Set(badBankAudit.violations.map((v) => v.code));
  assert.ok(bankCodes.has("unheld_target_title_claim"));
  assert.ok(bankCodes.has("tenure_stack_fusion"));
  assert.ok(bankCodes.has("missing_skill_leak"));

  // Verify deterministic fallback cleanly heals both summary & leaking bullet
  const bankFallback = applyDeterministicSafeFallback(bankResume, healedBadBank, bankPlan, badBankAudit, bankJob);
  const postFallbackAudit = auditTailoredResumeGrounding(bankResume, bankFallback, bankPlan, bankJob);
  assert.equal(postFallbackAudit.passed, true, `Banking fallback failed: ${JSON.stringify(postFallbackAudit.violations)}`);
  assert.ok(!bankFallback.experience[0].bullets!.some((b) => /\bSAS\b/i.test(b)));
  console.log("  ✓ Test 3 passed (Banking): Unheld Credit Risk Analyst claim, Basel III tenure fusion, & SAS leak caught & healed.");

  // --- 4. Direct Match across domains (structural qualifier stripping, zero domain hardcoding) ---
  const directNurse: Resume = {
    ...healthResume,
    summary: "Registered Nurse with 6+ years of acute inpatient care experience.",
    experience: [
      {
        job_title: "Registered Nurse",
        company: "City Hospital",
        location: "Singapore",
        start_date: "Jan 2020",
        end_date: "Present",
        technologies: ["Epic EHR", "Patient Triage", "BLS"],
        bullets: ["Delivered acute inpatient nursing care and Epic EHR charting."],
        description: null,
      },
    ],
  };
  const directNurseAudit = auditTailoredResumeGrounding(
    directNurse,
    validateAndHealResume(
      directNurse,
      {
        summary: "Registered Nurse with 6+ years of experience delivering acute inpatient care and Epic EHR charting.",
        skills: ["Epic EHR", "Patient Triage", "BLS"],
        experience: directNurse.experience,
        projects: [],
      },
      { ...healthPlan, role_fit_type: "direct_match", missing_skills_acknowledged: [] },
    ),
    { ...healthPlan, role_fit_type: "direct_match", missing_skills_acknowledged: [] },
    { job_title: "Senior Registered Nurse (ICU)" },
  );
  assert.equal(directNurseAudit.passed, true, `Direct Nurse match failed: ${JSON.stringify(directNurseAudit.violations)}`);

  const directBanker: Resume = {
    ...bankResume,
    summary: "Relationship Manager with 6+ years of experience in commercial banking.",
    experience: [
      {
        job_title: "Relationship Manager",
        company: "Pacific Metro Bank",
        location: "Singapore",
        start_date: "Jan 2020",
        end_date: "Present",
        technologies: ["KYC/AML", "Financial Statement Analysis"],
        bullets: ["Managed commercial client portfolios and KYC/AML reviews."],
        description: null,
      },
    ],
  };
  const directBankerAudit = auditTailoredResumeGrounding(
    directBanker,
    validateAndHealResume(
      directBanker,
      {
        summary: "Relationship Manager with 6+ years of experience managing commercial portfolios and KYC/AML reviews.",
        skills: ["KYC/AML", "Financial Statement Analysis"],
        experience: directBanker.experience,
        projects: [],
      },
      { ...bankPlan, role_fit_type: "direct_match", missing_skills_acknowledged: [] },
    ),
    { ...bankPlan, role_fit_type: "direct_match", missing_skills_acknowledged: [] },
    { job_title: "Senior Relationship Manager - Corporate Banking" },
  );
  assert.equal(directBankerAudit.passed, true, `Direct Banker match failed: ${JSON.stringify(directBankerAudit.violations)}`);
  console.log("  ✓ Test 4 passed: Structural qualifier matching works across Healthcare & Banking without hardcoding.");
  console.log("✓ All Cross-Domain Resume Tailor unit tests passed!");
}

async function runLiveTest() {
  console.log("\n▶ [Live LLM Test] Running customizeResumeWithLLM end-to-end...");
  const baseResume = buildITSupportFixture();
  const result = await customizeResumeWithLLM(baseResume, {
    job_title: "Full Stack Developer - Cloud",
    company: "Acme Health",
    level: "Mid-Senior",
    description:
      "We are seeking a Full Stack Developer - Cloud with 5+ years of experience building scalable cloud-native platforms, real-time dashboards, and responsive UIs in React, Next.js, Node.js, PostgreSQL, Firebase, and Kubernetes.",
  });

  console.log("\nGenerated Tailored Summary:\n" + result.summary);
  console.log("\nMatched Skills:", result.skills.join(", "));
}

async function main() {
  runDeterministicUnitTests();
  if (process.argv.includes("--live")) {
    await runLiveTest();
  }
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
