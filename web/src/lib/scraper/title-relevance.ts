import type { DreamJobProfile, LinkedInRelevanceStrictness, Resume } from "@/types";
import type { CandidateJob, KnownCandidate, MergedCandidate, TriagedCandidate } from "./types";

export const STRICTNESS_THRESHOLDS: Record<LinkedInRelevanceStrictness, number> = {
  strict: 68,
  balanced: 52,
  broad: 35,
};

export function getStrictnessThreshold(
  strictness?: LinkedInRelevanceStrictness | string | null
): number {
  if (strictness === "strict") return STRICTNESS_THRESHOLDS.strict;
  if (strictness === "broad") return STRICTNESS_THRESHOLDS.broad;
  return STRICTNESS_THRESHOLDS.balanced;
}

const STOP_WORDS = new Set([
  "and",
  "or",
  "the",
  "in",
  "of",
  "for",
  "with",
  "a",
  "an",
  "to",
  "at",
  "by",
  "on",
  "as",
  "not",
]);

const ROLE_WORDS = new Set([
  "engineer",
  "developer",
  "architect",
  "programmer",
  "specialist",
  "consultant",
  "lead",
  "manager",
  "analyst",
  "scientist",
  "designer",
  "technician",
  "coordinator",
  "administrator",
  "associate",
  "officer",
  "representative",
  "director",
  "head",
  "vp",
  "intern",
  "internship",
  "trainee",
  "senior",
  "junior",
  "staff",
  "principal",
]);

const KNOWN_CONCEPTS: Array<{ name: string; keywords: string[] }> = [
  { name: "full stack", keywords: ["full stack", "fullstack"] },
  {
    name: "solutions",
    keywords: [
      "solutions",
      "solution",
      "solutions architect",
      "solution architect",
      "solutions engineer",
      "solution engineer",
      "sales engineer",
      "forward deployed",
    ],
  },
  {
    name: "product support",
    keywords: [
      "product support",
      "technical support",
      "application support",
      "application production support",
      "production support",
      "customer support engineer",
      "customer engineer",
      "it support",
      "desktop support",
      "support specialist",
    ],
  },
  { name: "integration", keywords: ["integration", "integrations", "integration engineer"] },
  { name: "internal tools", keywords: ["internal tools", "tools engineer", "tooling"] },
  { name: "backend", keywords: ["backend", "back end", "server side", "api"] },
  { name: "frontend", keywords: ["frontend", "front end", "ui engineer", "web developer"] },
  {
    name: "devops",
    keywords: ["devops", "platform", "infrastructure", "sre", "site reliability", "cloud engineer"],
  },
  { name: "ai / ml", keywords: ["ai", "machine learning", "ml", "nlp", "llm", "genai", "deep learning"] },
  { name: "data", keywords: ["data engineer", "data analyst", "data scientist", "analytics engineer"] },
  { name: "mobile", keywords: ["mobile", "ios", "android", "react native", "flutter"] },
  { name: "qa", keywords: ["qa", "quality assurance", "sdet", "test automation", "automation engineer"] },
];

export type SeniorityTier =
  | "intern"
  | "junior"
  | "mid"
  | "senior"
  | "staff_lead"
  | "executive"
  | "unspecified";

/**
 * Normalizes job title / query strings so minor formatting and synonym differences align.
 */
export function normalizeRoleText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/["'()\[\]{}|,;:]/g, " ")
    .replace(/\bfull[- ]?stack\b/g, "full stack")
    .replace(/\bfront[- ]?end\b/g, "frontend")
    .replace(/\bback[- ]?end\b/g, "backend")
    .replace(/\bdevelopers?\b/g, "engineer")
    .replace(/\bdevs?\b/g, "engineer")
    .replace(/\bswe\b/g, "software engineer")
    .replace(/\bml\b/g, "machine learning")
    .replace(/\bsr\.?\b/g, "senior")
    .replace(/\bjr\.?\b/g, "junior")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strips boolean operators and quotes from a user query to extract positive search tokens.
 */
export function stripQuerySyntax(query: string): string {
  // Remove `NOT term` or `-"phrase"` clauses so exclusions aren't treated as desired title keywords
  const withoutNot = query
    .replace(/\bNOT\s+"[^"]+"/gi, " ")
    .replace(/\bNOT\s+\S+/gi, " ")
    .replace(/(?:^|\s)-\S+/g, " ")
    .replace(/\b(?:AND|OR)\b/g, " ");
  return normalizeRoleText(withoutNot);
}

export function tokenizeNormalized(text: string): string[] {
  return text
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !STOP_WORDS.has(t));
}

export function extractTitleSeniority(title: string): SeniorityTier {
  const lower = title.toLowerCase();
  if (/\b(intern|internship|co-op|coop|trainee|apprentice)\b/.test(lower)) {
    return "intern";
  }
  if (/\b(vp|vice president|chief|cto|ceo|cio|ciso|cpo|head of|director|distinguished|fellow)\b/.test(lower)) {
    return "executive";
  }
  if (/\b(staff|principal|engineering manager)\b/.test(lower)) {
    return "staff_lead";
  }
  if (/\b(junior|jr\.?|entry[- ]level|graduate|new grad)\b/.test(lower)) {
    return "junior";
  }
  if (/\b(senior|sr\.?|lead|iii|iv)\b/.test(lower)) {
    return "senior";
  }
  if (/\b(mid[- ]?level|ii)\b/.test(lower)) {
    return "mid";
  }
  return "unspecified";
}

export function hasWordBoundaryMatch(haystack: string, needle: string): boolean {
  const trimmed = needle.trim().toLowerCase();
  if (!trimmed) return false;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Handle tokens containing non-word symbols like C++, C#, .NET cleanly
  const prefix = /^[a-z0-9]/i.test(trimmed) ? "(?<![a-z0-9])" : "";
  const suffix = /[a-z0-9]$/i.test(trimmed) ? "(?![a-z0-9])" : "";
  return new RegExp(`${prefix}${escaped}${suffix}`, "i").test(haystack);
}

export interface QueryCandidateBatch {
  query: string;
  queryIndex: number;
  candidates: CandidateJob[];
}

export interface MergeCandidatesResult {
  merged: MergedCandidate[];
  discoveredRaw: number;
  skippedAlreadyInDb: number;
  /** Results that matched stored jobs, one entry per (job, search). */
  known: KnownCandidate[];
}

/**
 * Merges Phase 1 candidate cards across multiple queries into one deduplicated pool,
 * dropping listings already present in Supabase and preserving cross-query hit counts & priority rank.
 */
export function mergeLinkedInCandidates(
  batches: QueryCandidateBatch[],
  existingIds: Set<string>,
  companyTitleKeys: Set<string>,
  companyTitleToJobId?: Map<string, string>
): MergeCandidatesResult {
  const byJobId = new Map<string, MergedCandidate>();
  const seenCompanyTitleInPool = new Map<string, string>();
  const known = new Map<string, KnownCandidate>();
  let discoveredRaw = 0;
  let skippedAlreadyInDb = 0;
  const noteKnown = (item: CandidateJob, query: string, matchedJobId: string) => {
    const key = `${item.job_id}\u0000${query}`;
    if (!known.has(key)) known.set(key, { ...item, job_id: String(item.job_id), query, matchedJobId });
  };

  for (const batch of batches) {
    for (let rank = 0; rank < batch.candidates.length; rank++) {
      const item = batch.candidates[rank];
      discoveredRaw++;

      const jid = String(item.job_id);
      if (!jid) continue;

      if (existingIds.has(jid)) {
        skippedAlreadyInDb++;
        noteKnown(item, batch.query, jid);
        continue;
      }

      const comp = item.company?.trim();
      const title = item.job_title?.trim();
      const comboKey = comp && title ? `${comp.toLowerCase()}:::${title.toLowerCase()}` : null;

      if (comboKey && companyTitleKeys.has(comboKey)) {
        skippedAlreadyInDb++;
        noteKnown(item, batch.query, companyTitleToJobId?.get(comboKey) ?? jid);
        continue;
      }

      const existingEntry = byJobId.get(jid);
      if (existingEntry) {
        if (!existingEntry.matchedQueries.includes(batch.query)) {
          existingEntry.matchedQueries.push(batch.query);
        }
        if (batch.queryIndex < existingEntry.bestQueryIndex) {
          existingEntry.bestQueryIndex = batch.queryIndex;
        }
        if (rank < existingEntry.bestSearchRank) {
          existingEntry.bestSearchRank = rank;
        }
        continue;
      }

      // Collapse identical company+title posted under different LinkedIn IDs in the same pool
      if (comboKey && seenCompanyTitleInPool.has(comboKey)) {
        const primaryId = seenCompanyTitleInPool.get(comboKey)!;
        const primary = byJobId.get(primaryId);
        if (primary && !primary.matchedQueries.includes(batch.query)) {
          primary.matchedQueries.push(batch.query);
        }
        continue;
      }

      if (comboKey) {
        seenCompanyTitleInPool.set(comboKey, jid);
      }

      byJobId.set(jid, {
        job_id: jid,
        job_title: title || null,
        company: comp || null,
        location: item.location?.trim() || null,
        matchedQueries: [batch.query],
        bestQueryIndex: batch.queryIndex,
        bestSearchRank: rank,
      });
    }
  }

  return {
    merged: Array.from(byJobId.values()),
    discoveredRaw,
    skippedAlreadyInDb,
    known: Array.from(known.values()),
  };
}

export interface DeterministicTriageContext {
  queries: string[];
  baseResume?: Resume | null;
  dreamJobProfile?: DreamJobProfile | null;
  strictness?: LinkedInRelevanceStrictness;
}

function computeQueryTitleAlignment(
  rawTitle: string,
  normTitle: string,
  titleTokens: Set<string>,
  matchedQueries: string[]
): { score: number; matchedQuery: string; alignedQueryCount: number } {
  let bestScore = 0;
  let bestQuery = matchedQueries[0] || "";
  let alignedQueryCount = 0;

  for (const rawQuery of matchedQueries) {
    const cleanQuery = stripQuerySyntax(rawQuery);
    if (!cleanQuery) continue;

    let queryScore = 0;

    // 1. Direct normalized phrase containment
    // All matching below is whole-word: substring checks let "ai" match "maintenance" / "retail",
    // "go" match "google" and "bi" match "mobile", so unrelated titles passed the quality floor.
    if (
      hasWordBoundaryMatch(normTitle, cleanQuery) ||
      (normTitle.length >= 6 && hasWordBoundaryMatch(cleanQuery, normTitle))
    ) {
      queryScore = 55;
    } else {
      const qTokens = tokenizeNormalized(cleanQuery);
      const domainTokens = qTokens.filter((t) => !ROLE_WORDS.has(t));
      const roleTokens = qTokens.filter((t) => ROLE_WORDS.has(t));

      // 2. All non-role domain tokens appear in the job title
      if (domainTokens.length > 0 && domainTokens.every((t) => titleTokens.has(t) || hasWordBoundaryMatch(normTitle, t))) {
        queryScore = roleTokens.length === 0 || roleTokens.some((r) => titleTokens.has(r)) ? 48 : 42;
      } else {
        // 3. Concept / role-family synonym match
        let conceptHit = false;
        for (const concept of KNOWN_CONCEPTS) {
          if (
            concept.keywords.some((k) => hasWordBoundaryMatch(cleanQuery, k)) &&
            concept.keywords.some((k) => hasWordBoundaryMatch(normTitle, k) || hasWordBoundaryMatch(rawTitle, k))
          ) {
            conceptHit = true;
            break;
          }
        }
        if (conceptHit) {
          queryScore = roleTokens.some((r) => titleTokens.has(r)) ? 44 : 40;
        } else {
          // 4. Partial domain token overlap (require at least one domain token + role compatibility)
          const domainHits = domainTokens.filter((t) => titleTokens.has(t) || hasWordBoundaryMatch(normTitle, t));
          if (domainHits.length > 0 && (roleTokens.length === 0 || roleTokens.some((r) => titleTokens.has(r)))) {
            queryScore = 30;
          } else if (roleTokens.some((r) => titleTokens.has(r))) {
            // 5. Generic role-word overlap only (e.g. querying "AI Engineer" and getting "Mechanical Engineer")
            queryScore = domainTokens.length === 0 ? 35 : 12;
          }
        }
      }
    }

    if (queryScore >= 25) {
      alignedQueryCount++;
    }
    if (queryScore > bestScore) {
      bestScore = queryScore;
      bestQuery = rawQuery;
    }
  }

  return { score: bestScore, matchedQuery: bestQuery, alignedQueryCount };
}

function computeResumeTitleFit(rawTitle: string, normTitle: string, baseResume?: Resume | null): number {
  if (!baseResume) return 10; // Neutral baseline for cold-start users without a parsed resume

  const titleTokens = new Set(tokenizeNormalized(normTitle));
  let points = 0;

  // Overlap with past experience titles (up to 12 pts)
  const expTitles = (baseResume.experience || [])
    .map((e) => normalizeRoleText(e.job_title || ""))
    .filter(Boolean);

  let bestExpOverlap = 0;
  for (const expTitle of expTitles) {
    if (normTitle.includes(expTitle) || expTitle.includes(normTitle)) {
      bestExpOverlap = 12;
      break;
    }
    const expDomain = tokenizeNormalized(expTitle).filter((t) => !ROLE_WORDS.has(t));
    if (expDomain.length > 0) {
      const hits = expDomain.filter((t) => titleTokens.has(t) || normTitle.includes(t)).length;
      const pts = Math.min(12, Math.round((hits / expDomain.length) * 12));
      if (pts > bestExpOverlap) bestExpOverlap = pts;
    }
  }
  points += bestExpOverlap;

  // Overlap with top skills in title (up to 8 pts)
  const lowerTitle = rawTitle.toLowerCase();
  const skills = (baseResume.skills || []).slice(0, 30);
  let skillHits = 0;
  for (const skill of skills) {
    if (skill && skill.trim().length >= 2 && hasWordBoundaryMatch(lowerTitle, skill)) {
      skillHits++;
      if (skillHits >= 2) break;
    }
  }
  points += skillHits * 4;

  return Math.min(20, points);
}

/**
 * Evaluates merged Phase 1 candidates deterministically (0 LLM cost) for hard rejections
 * and baseline relevance scoring.
 */
export function scoreCandidatesDeterministically(
  candidates: MergedCandidate[],
  context: DeterministicTriageContext
): TriagedCandidate[] {
  const threshold = getStrictnessThreshold(context.strictness);
  const blacklisted = (context.dreamJobProfile?.blacklisted_companies || [])
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  const dealbreakers = (context.dreamJobProfile?.dealbreaker_tech_stack || [])
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const targetSeniorities = new Set(
    (context.dreamJobProfile?.target_seniorities || []).map((s) => s.toLowerCase())
  );
  const allQueriesLower = context.queries.map((q) => q.toLowerCase());

  return candidates.map((candidate) => {
    const rawTitle = candidate.job_title || "";
    const rawCompany = candidate.company || "";
    const normTitle = normalizeRoleText(rawTitle);
    const titleTokens = new Set(tokenizeNormalized(normTitle));

    // Hard Exclusion 1: Blacklisted company
    if (rawCompany && blacklisted.length > 0) {
      const compLower = rawCompany.toLowerCase();
      const matchedBlacklist = blacklisted.find(
        (b) => compLower === b || compLower.includes(b) || b.includes(compLower)
      );
      if (matchedBlacklist) {
        return {
          ...candidate,
          deterministicScore: 0,
          finalScore: 0,
          passed: false,
          hardRejected: true,
          reason: `Blacklisted company (${matchedBlacklist})`,
          reasonCode: "blocked_company",
        };
      }
    }

    // Hard Exclusion 2: Dealbreaker tech explicitly named in job title (unless queried)
    if (rawTitle && dealbreakers.length > 0) {
      const matchedDealbreaker = dealbreakers.find(
        (tech) =>
          hasWordBoundaryMatch(rawTitle, tech) &&
          !candidate.matchedQueries.some((q) => hasWordBoundaryMatch(q, tech))
      );
      if (matchedDealbreaker) {
        return {
          ...candidate,
          deterministicScore: 0,
          finalScore: 0,
          passed: false,
          hardRejected: true,
          reason: `Dealbreaker tech in title (${matchedDealbreaker})`,
          reasonCode: "dealbreaker",
        };
      }
    }

    // Hard Exclusion 3: Query-safe seniority guardrail
    const titleSeniority = extractTitleSeniority(rawTitle);
    const queryMentionsTier = (patterns: RegExp) =>
      candidate.matchedQueries.some((q) => patterns.test(q)) ||
      allQueriesLower.some((q) => patterns.test(q));

    if (
      titleSeniority === "intern" &&
      !queryMentionsTier(/\b(intern|internship|trainee|co-op|coop|apprentice)\b/i) &&
      !targetSeniorities.has("intern")
    ) {
      return {
        ...candidate,
        deterministicScore: 5,
        finalScore: 5,
        passed: false,
        hardRejected: true,
        reason: "Seniority mismatch (Internship role not targeted)",
        reasonCode: "seniority",
      };
    }

    if (
      titleSeniority === "executive" &&
      !queryMentionsTier(/\b(vp|vice president|chief|cto|ceo|cio|ciso|cpo|head|director|distinguished|fellow)\b/i) &&
      !targetSeniorities.has("executive") &&
      !targetSeniorities.has("director") &&
      !targetSeniorities.has("manager")
    ) {
      return {
        ...candidate,
        deterministicScore: 10,
        finalScore: 10,
        passed: false,
        hardRejected: true,
        reason: "Seniority mismatch (Executive/Director/Distinguished role not targeted)",
        reasonCode: "seniority",
      };
    }

    let seniorityPenalty = 0;
    if (targetSeniorities.size > 0) {
      if (
        titleSeniority === "junior" &&
        !targetSeniorities.has("junior") &&
        !queryMentionsTier(/\b(junior|jr\.?|graduate|entry|associate)\b/i)
      ) {
        seniorityPenalty = 18;
      } else if (
        titleSeniority === "staff_lead" &&
        !targetSeniorities.has("lead") &&
        !targetSeniorities.has("manager") &&
        !queryMentionsTier(/\b(staff|principal|manager|lead)\b/i)
      ) {
        seniorityPenalty = 15;
      }
    }

    const { score: queryAlignScore, alignedQueryCount } = computeQueryTitleAlignment(
      rawTitle,
      normTitle,
      titleTokens,
      candidate.matchedQueries
    );
    const multiQueryBonus = Math.min(15, Math.max(0, alignedQueryCount - 1) * 8);
    const priorityBonus = Math.max(0, 10 - candidate.bestQueryIndex * 2);
    const rawResumeBonus = computeResumeTitleFit(rawTitle, normTitle, context.baseResume);
    // Avoid penalizing valid adjacent-role / career-pivot queries solely on past title wording
    const resumeBonus = queryAlignScore >= 38 ? Math.max(8, rawResumeBonus) : rawResumeBonus;

    const hardwareFieldPenalty =
      /\b(hardware|mechanical|electrical|field service|civil|facilities)\b/i.test(rawTitle) &&
      !queryMentionsTier(/\b(hardware|mechanical|electrical|field|civil|facilities)\b/i)
        ? 18
        : 0;

    const deterministicScore = Math.max(
      0,
      Math.min(
        100,
        queryAlignScore + multiQueryBonus + priorityBonus + resumeBonus - seniorityPenalty - hardwareFieldPenalty
      )
    );

    const reason =
      queryAlignScore === 0
        ? "Title lacks query keywords (likely body-only LinkedIn match)"
        : queryAlignScore <= 12
          ? "Only generic role word matched; domain mismatch"
          : seniorityPenalty > 0
            ? `Deterministic score ${deterministicScore} (seniority penalty -${seniorityPenalty})`
            : `Deterministic title & profile alignment (${deterministicScore}/100)`;

    return {
      ...candidate,
      deterministicScore,
      finalScore: deterministicScore,
      passed: deterministicScore >= threshold,
      hardRejected: false,
      reason,
      ...(deterministicScore >= threshold ? {} : { reasonCode: "low_title_match" as const }),
    };
  });
}
