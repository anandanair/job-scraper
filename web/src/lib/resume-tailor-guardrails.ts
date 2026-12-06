import type {
  CurationPlan,
  Experience,
  Resume,
  TailoringAuditResult,
  TailoringViolation,
} from "@/types";

export type TailoredResumePayload = Omit<
  Resume,
  "id" | "created_at" | "parsed_at" | "last_updated" | "resume_link"
>;

const LEADING_BULLET_REGEX = /^[\s•*–—◦▪‣⁃+\-]+/g;

const TITLE_NOISE_MODIFIERS = new Set([
  "senior",
  "sr",
  "junior",
  "jr",
  "mid",
  "mid-level",
  "midlevel",
  "lead",
  "principal",
  "associate",
  "entry",
  "entry-level",
  "intern",
  "internship",
  "trainee",
  "remote",
  "hybrid",
  "onsite",
  "on-site",
  "contract",
  "freelance",
  "part-time",
  "full-time",
  "i",
  "ii",
  "iii",
  "iv",
  "v",
]);

const GENERIC_SOFT_SKILLS = new Set([
  "communication",
  "leadership",
  "teamwork",
  "collaboration",
  "problem solving",
  "problem-solving",
  "time management",
  "interpersonal skills",
  "organization",
  "adaptability",
]);

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

/**
 * Normalizes bullet arrays or newline-delimited descriptions into clean bullet strings.
 */
function cleanBulletList(
  rawBullets: unknown,
  fallbackDescription?: string | null,
  baseBullets?: string[] | null,
): string[] {
  const strip = (b: string) => b.trim().replace(LEADING_BULLET_REGEX, "").trim();

  if (Array.isArray(rawBullets)) {
    const cleaned = rawBullets
      .filter((b): b is string => typeof b === "string" && b.trim().length > 0)
      .map(strip)
      .filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }

  if (fallbackDescription && fallbackDescription.trim().length > 0) {
    const cleaned = fallbackDescription
      .split("\n")
      .map(strip)
      .filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }

  if (Array.isArray(baseBullets) && baseBullets.length > 0) {
    return baseBullets.map(strip).filter(Boolean);
  }

  return [];
}

/**
 * Escapes regex metacharacters and matches a technical term with safe token boundaries
 * (supporting symbols like C++, C#, .NET, Node.js, React/Next.js).
 */
export function containsTermWithBoundary(haystack: string, term: string): boolean {
  const trimmed = term.trim();
  if (!trimmed || !haystack) return false;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const prefix = /^[a-z0-9]/i.test(trimmed) ? "(?<![a-z0-9])" : "(?<![a-z0-9.])";
  const suffix = /[a-z0-9]$/i.test(trimmed) ? "(?![a-z0-9])" : "(?=$|[\\s.,;:/()\\[\\]])";
  return new RegExp(`${prefix}${escaped}${suffix}`, "i").test(haystack);
}

/**
 * Serializes all factual content of the Master Resume for deterministic verification.
 */
export function serializeBaseResumeText(baseResume: Resume): string {
  const parts: string[] = [];
  if (baseResume.summary) parts.push(baseResume.summary);
  if (baseResume.skills?.length) parts.push(baseResume.skills.join(" | "));

  for (const exp of baseResume.experience || []) {
    parts.push(exp.job_title || "");
    parts.push(exp.company || "");
    if (exp.technologies?.length) parts.push(exp.technologies.join(" | "));
    if (exp.bullets?.length) parts.push(exp.bullets.join("\n"));
    if (exp.description) parts.push(exp.description);
    if (exp.context_notes) parts.push(exp.context_notes);
  }

  for (const proj of baseResume.projects || []) {
    parts.push(proj.name || "");
    if (proj.role) parts.push(proj.role);
    if (proj.technologies?.length) parts.push(proj.technologies.join(" | "));
    if (proj.bullets?.length) parts.push(proj.bullets.join("\n"));
    if (proj.description) parts.push(proj.description);
    if (proj.context_notes) parts.push(proj.context_notes);
  }

  for (const cert of baseResume.certifications || []) {
    parts.push(cert.name || "");
    if (cert.issuer) parts.push(cert.issuer);
  }

  return parts.filter(Boolean).join("\n");
}

/**
 * Filters Stage 1's missing_skills_acknowledged to concrete terms genuinely absent from baseResume.
 */
export function getVerifiedMissingSkills(
  baseResume: Resume,
  curationPlan: CurationPlan,
): string[] {
  const candidates = Array.isArray(curationPlan.missing_skills_acknowledged)
    ? curationPlan.missing_skills_acknowledged
    : [];
  if (candidates.length === 0) return [];

  const baseText = serializeBaseResumeText(baseResume);
  const verified: string[] = [];
  const seen = new Set<string>();

  for (const raw of candidates) {
    if (typeof raw !== "string") continue;
    const term = raw.trim();
    if (!term || term.length < 2 || term.length > 45) continue;
    if (term.split(/\s+/).length > 5) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    if (!containsTermWithBoundary(baseText, term)) {
      seen.add(key);
      verified.push(term);
    }
  }

  return verified;
}

/**
 * Normalizes a job title into core role tokens by stripping universal seniority and work-mode modifiers.
 */
function normalizeCoreRoleTokens(rawTitle: string): string[] {
  const cleaned = rawTitle
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[-–—|/,:]+/g, " ")
    .toLowerCase();

  return cleaned
    .split(/\s+/)
    .map((t) => t.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ""))
    .filter((t) => t && !TITLE_NOISE_MODIFIERS.has(t));
}

/**
 * Extracts normalized title variants structurally (both full title and primary title before
 * qualifiers such as "- Corporate Banking", "- Cloud", or "(ICU)") without domain-specific hardcoding.
 */
function getCoreRoleVariants(rawTitle: string): string[] {
  const variants = new Set<string>();

  const fullNormalized = normalizeCoreRoleTokens(rawTitle).join(" ");
  if (fullNormalized.length >= 4) variants.add(fullNormalized);

  const primarySegment = rawTitle.split(/\s+[-–—|/]\s+|\s*[(\[]/)[0] || "";
  const primaryNormalized = normalizeCoreRoleTokens(primarySegment).join(" ");
  if (primaryNormalized.length >= 4) variants.add(primaryNormalized);

  return Array.from(variants);
}

function isTargetTitleHeldInBaseResume(baseResume: Resume, targetJobTitle: string): boolean {
  const targetVariants = getCoreRoleVariants(targetJobTitle);
  if (targetVariants.length === 0) return true;

  const baseTitles: string[] = (baseResume.experience || [])
    .map((e) => e.job_title)
    .filter((t): t is string => Boolean(t && t.trim()));

  // Also include the opening headline identity of baseResume.summary
  if (baseResume.summary) {
    const firstSentence = baseResume.summary.split(/[.\n]/)[0] || "";
    const openingClause = firstSentence.split(/\bwith\s+\d+/i)[0] || firstSentence;
    baseTitles.push(openingClause);
  }

  for (const held of baseTitles) {
    const heldNormalized = normalizeCoreRoleTokens(held).join(" ");
    if (!heldNormalized) continue;
    for (const target of targetVariants) {
      const targetNorm = normalizeCoreRoleTokens(target).join(" ");
      if (
        heldNormalized === targetNorm ||
        containsTermWithBoundary(heldNormalized, targetNorm) ||
        containsTermWithBoundary(targetNorm, heldNormalized)
      ) {
        return true;
      }
    }
  }

  return false;
}

function detectUnheldTargetTitleClaim(
  baseResume: Resume,
  tailoredSummary: string,
  targetJobTitle?: string,
): TailoringViolation | null {
  if (!targetJobTitle || !targetJobTitle.trim() || !tailoredSummary.trim()) {
    return null;
  }

  if (isTargetTitleHeldInBaseResume(baseResume, targetJobTitle)) {
    return null;
  }

  const targetVariants = getCoreRoleVariants(targetJobTitle);
  if (targetVariants.length === 0) return null;

  const firstSentence = (tailoredSummary.split(/(?<=[.!?])\s+|\n/)[0] || "").trim();
  // Inspect the headline identity clause before "with X+ years" / "specializing" / comma
  const headlineClause = (
    firstSentence.split(/\bwith\s+\d+\+?|\bspecializing\b|\bbringing\b|\boffering\b|,/i)[0] ||
    firstSentence
  ).trim();

  const normalizedHeadline = normalizeCoreRoleTokens(headlineClause).join(" ");
  for (const variant of targetVariants) {
    const normVariant = normalizeCoreRoleTokens(variant).join(" ");
    if (normVariant && containsTermWithBoundary(normalizedHeadline, normVariant)) {
      return {
        code: "unheld_target_title_claim",
        field: "summary",
        matched_term: targetJobTitle,
        detail: `Summary opens by claiming "${headlineClause}" as headline identity, but target title "${targetJobTitle}" was not held in Master Resume.`,
      };
    }
  }

  return null;
}

/**
 * Parses fuzzy resume dates ("Jul 2025", "2025-07", "2024", "Present") into fractional years.
 */
function parseFuzzyYear(raw?: string | null): number | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  if (/^(present|current|now|ongoing|today)$/.test(trimmed)) {
    const now = new Date();
    return now.getFullYear() + now.getMonth() / 12;
  }

  const ym = trimmed.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/);
  if (ym) {
    const year = parseInt(ym[1], 10);
    const month = Math.max(1, Math.min(12, parseInt(ym[2], 10))) - 1;
    return year + month / 12;
  }

  const my = trimmed.match(/^([a-z]+)\s+(\d{4})$/);
  if (my && MONTH_MAP[my[1]] !== undefined) {
    return parseInt(my[2], 10) + MONTH_MAP[my[1]] / 12;
  }

  const yOnly = trimmed.match(/^(\d{4})$/);
  if (yOnly) {
    return parseInt(yOnly[1], 10) + 0.5;
  }

  return null;
}

function getExperienceDurationYears(exp: Experience): number | null {
  const start = parseFuzzyYear(exp.start_date);
  const end = parseFuzzyYear(exp.end_date || "Present");
  if (start === null || end === null || end < start) return null;
  return Math.max(0.1, Math.min(40, end - start));
}

function collectCheckableDomainSkills(baseResume: Resume): string[] {
  const terms = new Set<string>();
  const add = (t?: string | null) => {
    if (!t) return;
    const clean = t.trim();
    if (clean.length < 2 || clean.length > 40) return;
    if (GENERIC_SOFT_SKILLS.has(clean.toLowerCase())) return;
    terms.add(clean);
  };

  for (const s of baseResume.skills || []) add(s);
  for (const e of baseResume.experience || []) {
    for (const t of e.technologies || []) add(t);
  }
  for (const p of baseResume.projects || []) {
    for (const t of p.technologies || []) add(t);
  }

  return Array.from(terms);
}

function detectTenureStackFusion(
  baseResume: Resume,
  tailoredSummary: string,
): TailoringViolation | null {
  const experiences = baseResume.experience || [];
  if (experiences.length === 0 || !tailoredSummary.trim()) return null;

  const expMeta = experiences.map((exp) => ({
    duration: getExperienceDurationYears(exp),
    text: [
      exp.job_title || "",
      (exp.technologies || []).join(" | "),
      (exp.bullets || []).join("\n"),
      exp.description || "",
      exp.context_notes || "",
    ].join("\n"),
  }));

  // Require at least one parseable role duration before running tenure math
  if (!expMeta.some((e) => e.duration !== null)) return null;

  const domainSkills = collectCheckableDomainSkills(baseResume);
  if (domainSkills.length === 0) return null;

  const tenurePattern =
    /(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:(?:hands-on|professional|industry|relevant|combined|practical|clinical|direct)\s+)?(?:experience\s+)?(?:in|with|managing|leading|supporting|analyzing|auditing|administering|operating|overseeing|handling|treating|advising|underwriting|building|developing|engineering|designing|delivering|using|utilizing|across)\s+([^.;\n]+)/gi;

  let match: RegExpExecArray | null;
  while ((match = tenurePattern.exec(tailoredSummary)) !== null) {
    const claimedYears = parseFloat(match[1]);
    if (isNaN(claimedYears) || claimedYears < 2) continue;

    // Stop clause before secondary bridge connectors (", while...", ", and hands-on...", etc.)
    const rawClause = match[2];
    const scopedClause = rawClause
      .split(/,\s*(?:and|with|while|plus|combined with|alongside)\b|\band\s+(?:hands-on|practical|proven|recent|additional|custom)\b/i)[0]
      .trim();

    for (const term of domainSkills) {
      if (!containsTermWithBoundary(scopedClause, term)) continue;

      let backedYears = 0;
      let hasUnparseableMatch = false;
      for (const meta of expMeta) {
        if (containsTermWithBoundary(meta.text, term)) {
          if (meta.duration === null) {
            hasUnparseableMatch = true;
          } else {
            backedYears += meta.duration;
          }
        }
      }

      if (hasUnparseableMatch) continue;

      if (claimedYears > backedYears + 1.5) {
        return {
          code: "tenure_stack_fusion",
          field: "summary",
          matched_term: term,
          detail: `Summary attributes ${claimedYears}+ years of experience to "${term}", but Master Resume work history backs ~${backedYears.toFixed(1)} years.`,
        };
      }
    }
  }

  return null;
}

/**
 * Stage 2.5a: Deterministic Code Validation & Integrity Healing (0 LLM Cost)
 * Enforces zero dropped jobs, strict timeline fidelity, exact project subsets,
 * strips verified missing skills from skills[], and merges base static sections.
 */
export function validateAndHealResume(
  baseResume: Resume,
  tailoredRaw: any,
  curationPlan: CurationPlan,
): TailoredResumePayload {
  // 1. Summary healing
  let summary = tailoredRaw?.summary;
  if (!summary || typeof summary !== "string" || summary.trim().length < 20) {
    summary =
      curationPlan.strategy_summary ||
      baseResume.summary ||
      "Experienced professional.";
  }

  // 2. Skills healing (ensure non-empty and strip genuinely missing skills)
  const verifiedMissing = getVerifiedMissingSkills(baseResume, curationPlan);
  let skills: string[] = [];
  if (Array.isArray(tailoredRaw?.skills) && tailoredRaw.skills.length > 0) {
    skills = tailoredRaw.skills.filter(
      (s: any): s is string => typeof s === "string" && s.trim().length > 0,
    );
  }
  if (skills.length === 0) {
    skills =
      curationPlan.selected_skills?.length > 0
        ? [...curationPlan.selected_skills]
        : (baseResume.skills || []).slice(0, 15);
  }

  if (verifiedMissing.length > 0) {
    skills = skills.filter(
      (skill) => !verifiedMissing.some((m) => containsTermWithBoundary(skill, m)),
    );
    if (skills.length === 0) {
      skills = (baseResume.skills || []).slice(0, 15);
    }
  }

  // 3. Experience healing (Strictly preserve timeline, employers, titles, dates)
  const baseExp = baseResume.experience || [];
  const rawExp = Array.isArray(tailoredRaw?.experience)
    ? tailoredRaw.experience
    : [];

  const healedExperience = baseExp.map((origExp, index) => {
    const matchingTailored =
      rawExp.find(
        (e: any) =>
          e.company?.toLowerCase().trim() ===
            origExp.company?.toLowerCase().trim() &&
          e.job_title?.toLowerCase().trim() ===
            origExp.job_title?.toLowerCase().trim(),
      ) ||
      rawExp[index] ||
      rawExp.find(
        (e: any) =>
          e.company &&
          origExp.company &&
          e.company.toLowerCase().trim() ===
            origExp.company.toLowerCase().trim(),
      );

    let description = matchingTailored?.description;
    if (
      !description ||
      typeof description !== "string" ||
      description.trim().length < 15
    ) {
      description = origExp.description || "";
    }

    const bullets = cleanBulletList(
      matchingTailored?.bullets,
      description,
      origExp.bullets,
    );

    return {
      job_title: origExp.job_title,
      company: origExp.company,
      location: origExp.location,
      start_date: origExp.start_date,
      end_date: origExp.end_date,
      technologies: origExp.technologies || [],
      bullets,
      description: bullets.length > 0 ? bullets.join("\n") : description.trim(),
    };
  });

  // 4. Projects healing (Ensure only valid base projects, max 3)
  const baseProjects = baseResume.projects || [];
  const rawProjects = Array.isArray(tailoredRaw?.projects)
    ? tailoredRaw.projects
    : [];

  let healedProjects: any[] = [];
  for (const p of rawProjects) {
    if (!p || !p.name) continue;
    const origProj = baseProjects.find(
      (bp) =>
        bp.name && bp.name.toLowerCase().trim() === p.name.toLowerCase().trim(),
    );
    if (origProj) {
      const projDesc =
        p.description &&
        typeof p.description === "string" &&
        p.description.trim().length > 10
          ? p.description.trim()
          : origProj.description || "";

      const bullets = cleanBulletList(p.bullets, projDesc, origProj.bullets);

      healedProjects.push({
        name: origProj.name,
        role: origProj.role || p.role || null,
        url: origProj.url || p.url || null,
        date: origProj.date || p.date || null,
        technologies: origProj.technologies || p.technologies || [],
        bullets,
        description: bullets.length > 0 ? bullets.join("\n") : projDesc,
      });
    }
  }

  if (healedProjects.length === 0 && baseProjects.length > 0) {
    const selectedNames = new Set(
      (curationPlan.selected_project_names || []).map((n) =>
        n.toLowerCase().trim(),
      ),
    );
    const matching = baseProjects.filter((bp) =>
      selectedNames.has(bp.name.toLowerCase().trim()),
    );
    const fallbackProjects =
      matching.length > 0 ? matching : baseProjects.slice(0, 2);

    healedProjects = fallbackProjects.map((bp) => {
      const bullets = cleanBulletList(bp.bullets, bp.description);
      return {
        name: bp.name,
        role: bp.role || null,
        url: bp.url || null,
        date: bp.date || null,
        technologies: bp.technologies || [],
        bullets,
        description:
          bp.description || (bullets.length > 0 ? bullets.join("\n") : ""),
      };
    });
  }

  healedProjects = healedProjects.slice(0, 3);

  return {
    name: baseResume.name || "",
    email: baseResume.email || "",
    phone: baseResume.phone || "",
    location: baseResume.location || "",
    summary: summary.trim(),
    skills,
    education: baseResume.education || [],
    experience: healedExperience,
    projects: healedProjects,
    certifications: baseResume.certifications || [],
    languages: baseResume.languages || [],
    links: baseResume.links || {
      linkedin: null,
      github: null,
      portfolio: null,
    },
  };
}

/**
 * Stage 2.5b: Deterministic Grounding & Truthfulness Audit (0 LLM Cost).
 * Catches unheld target title claims in the summary, tenure-stack fusion,
 * and leaked missing skills across summary, skills, experience, and projects.
 */
export function auditTailoredResumeGrounding(
  baseResume: Resume,
  tailoredResume: TailoredResumePayload,
  curationPlan: CurationPlan,
  jobDetails: { job_title?: string },
): TailoringAuditResult {
  const violations: TailoringViolation[] = [];

  const titleViolation = detectUnheldTargetTitleClaim(
    baseResume,
    tailoredResume.summary || "",
    jobDetails.job_title,
  );
  if (titleViolation) violations.push(titleViolation);

  const tenureViolation = detectTenureStackFusion(
    baseResume,
    tailoredResume.summary || "",
  );
  if (tenureViolation) violations.push(tenureViolation);

  const verifiedMissing = getVerifiedMissingSkills(baseResume, curationPlan);
  for (const missingTerm of verifiedMissing) {
    if (containsTermWithBoundary(tailoredResume.summary || "", missingTerm)) {
      violations.push({
        code: "missing_skill_leak",
        field: "summary",
        matched_term: missingTerm,
        detail: `Summary references acknowledged missing skill "${missingTerm}".`,
      });
    }
    if (
      (tailoredResume.skills || []).some((s) =>
        containsTermWithBoundary(s, missingTerm),
      )
    ) {
      violations.push({
        code: "missing_skill_leak",
        field: "skills",
        matched_term: missingTerm,
        detail: `Skills list includes acknowledged missing skill "${missingTerm}".`,
      });
    }
    for (const exp of tailoredResume.experience || []) {
      const expText = (exp.bullets || []).join("\n") || exp.description || "";
      if (containsTermWithBoundary(expText, missingTerm)) {
        violations.push({
          code: "missing_skill_leak",
          field: "experience",
          matched_term: missingTerm,
          detail: `Experience "${exp.job_title} @ ${exp.company}" mentions missing skill "${missingTerm}".`,
        });
      }
    }
    for (const proj of tailoredResume.projects || []) {
      const projText = (proj.bullets || []).join("\n") || proj.description || "";
      if (containsTermWithBoundary(projText, missingTerm)) {
        violations.push({
          code: "missing_skill_leak",
          field: "projects",
          matched_term: missingTerm,
          detail: `Project "${proj.name}" mentions missing skill "${missingTerm}".`,
        });
      }
    }
  }

  return {
    passed: violations.length === 0,
    violations,
  };
}

/**
 * Deterministic safe fallback used only if conditional LLM repair still violates grounding rules.
 */
export function applyDeterministicSafeFallback(
  baseResume: Resume,
  tailoredResume: TailoredResumePayload,
  curationPlan: CurationPlan,
  audit: TailoringAuditResult,
  jobDetails: { job_title?: string },
): TailoredResumePayload {
  const verifiedMissing = getVerifiedMissingSkills(baseResume, curationPlan);
  const summaryViolated = audit.violations.some((v) => v.field === "summary");

  let nextSummary = tailoredResume.summary;
  if (summaryViolated) {
    const strategyCandidate = (curationPlan.strategy_summary || "").trim();
    const strategyAudit = strategyCandidate
      ? auditTailoredResumeGrounding(
          baseResume,
          { ...tailoredResume, summary: strategyCandidate, experience: [], projects: [], skills: [] },
          curationPlan,
          jobDetails,
        )
      : null;

    if (
      strategyCandidate.length >= 20 &&
      strategyAudit &&
      !strategyAudit.violations.some((v) => v.field === "summary")
    ) {
      nextSummary = strategyCandidate;
    } else if (baseResume.summary && baseResume.summary.trim().length >= 20) {
      nextSummary = baseResume.summary.trim();
    } else if (curationPlan.verified_primary_identity?.trim()) {
      const topSkills = tailoredResume.skills.slice(0, 6).join(", ");
      nextSummary = topSkills
        ? `${curationPlan.verified_primary_identity.trim()}. Hands-on experience with ${topSkills}.`
        : `${curationPlan.verified_primary_identity.trim()}.`;
    } else {
      const primaryRole = baseResume.experience?.[0]?.job_title?.trim();
      const topSkills = tailoredResume.skills.slice(0, 5).join(", ");
      nextSummary = primaryRole
        ? `${primaryRole}${topSkills ? ` with proven experience in ${topSkills}` : ""}.`
        : "Experienced professional.";
    }
  }

  const nextSkills =
    verifiedMissing.length > 0
      ? tailoredResume.skills.filter(
          (s) => !verifiedMissing.some((m) => containsTermWithBoundary(s, m)),
        )
      : tailoredResume.skills;

  const baseExp = baseResume.experience || [];
  const nextExperience = tailoredResume.experience.map((exp, idx) => {
    if (verifiedMissing.length === 0) return exp;
    const expText = (exp.bullets || []).join("\n") || exp.description || "";
    const hasLeak = verifiedMissing.some((m) =>
      containsTermWithBoundary(expText, m),
    );
    if (!hasLeak) return exp;

    const orig =
      baseExp.find(
        (b) =>
          b.company?.toLowerCase().trim() === exp.company?.toLowerCase().trim() &&
          b.job_title?.toLowerCase().trim() === exp.job_title?.toLowerCase().trim(),
      ) || baseExp[idx];
    if (!orig) return exp;
    const restoredBullets = cleanBulletList(orig.bullets, orig.description);
    return {
      ...exp,
      bullets: restoredBullets,
      description:
        restoredBullets.length > 0
          ? restoredBullets.join("\n")
          : (orig.description || "").trim(),
    };
  });

  const baseProjects = baseResume.projects || [];
  const nextProjects = tailoredResume.projects.map((proj) => {
    if (verifiedMissing.length === 0) return proj;
    const projText = (proj.bullets || []).join("\n") || proj.description || "";
    const hasLeak = verifiedMissing.some((m) =>
      containsTermWithBoundary(projText, m),
    );
    if (!hasLeak) return proj;

    const orig = baseProjects.find(
      (bp) => bp.name?.toLowerCase().trim() === proj.name?.toLowerCase().trim(),
    );
    if (!orig) return proj;
    const restoredBullets = cleanBulletList(orig.bullets, orig.description);
    return {
      ...proj,
      bullets: restoredBullets,
      description:
        restoredBullets.length > 0
          ? restoredBullets.join("\n")
          : (orig.description || "").trim(),
    };
  });

  return {
    ...tailoredResume,
    summary: nextSummary,
    skills:
      nextSkills.length > 0
        ? nextSkills
        : (baseResume.skills || []).slice(0, 15),
    experience: nextExperience,
    projects: nextProjects,
  };
}
