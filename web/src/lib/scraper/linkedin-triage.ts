import type { DreamJobProfile, LinkedInRelevanceStrictness, Resume } from "@/types";
import { triageLinkedInCandidatesWithLLM } from "../llm";
import {
  getStrictnessThreshold,
  mergeLinkedInCandidates,
  scoreCandidatesDeterministically,
  type QueryCandidateBatch,
} from "./title-relevance";
import { planTerms } from "../plan/to-profile";
import type { SearchPlan } from "../plan/types";
import type { KnownCandidate, TriagedCandidate, TriageRejectionSample } from "./types";

const MAX_CANDIDATES_FOR_LLM_TRIAGE = 120;
const LLM_TRIAGE_CHUNK_SIZE = 18;
const MAX_REJECTION_SAMPLES = 8;

export interface HybridTriageOptions {
  batches: QueryCandidateBatch[];
  queries: string[];
  /**
   * The whole plan. Skips are remembered across runs whose searches differ, so titles are judged
   * against every search word, not only this run's.
   */
  plan?: SearchPlan | null;
  existingIds: Set<string>;
  companyTitleKeys: Set<string>;
  companyTitleToJobId?: Map<string, string>;
  baseResume?: Resume | null;
  dreamJobProfile?: DreamJobProfile | null;
  strictness?: LinkedInRelevanceStrictness;
  useLlmTriage?: boolean;
  llmTriager?: typeof triageLinkedInCandidatesWithLLM;
  /** True for listings skipped on an earlier run under the same settings: left out, not judged again. */
  isRememberedSkip?: (jobId: string) => boolean;
}

export interface HybridTriageResult {
  winners: TriagedCandidate[];
  allTriaged: TriagedCandidate[];
  discoveredRaw: number;
  uniqueCandidates: number;
  skippedAlreadyInDb: number;
  hardRejected: number;
  llmTriageUsed: boolean;
  passedQualityFloor: number;
  rejectedBelowFloor: number;
  sampleRejections: TriageRejectionSample[];
  /** Results that matched stored jobs, one entry per (job, search). */
  known: KnownCandidate[];
  /** Listing ids left out because they were skipped before under the same settings. */
  rememberedSkipIds: string[];
}

/**
 * Runs the Hybrid Phase 1 Triage pipeline:
 * 1. Global merge & deduplication across all queries.
 * 2. Deterministic hard filters + baseline scoring (0 LLM cost).
 * 3. Optional 1-call batch LLM title triage (with seamless deterministic fallback).
 * 4. Strict quality floor filtering & global ranking.
 */
export async function triageLinkedInCandidates(
  options: HybridTriageOptions
): Promise<HybridTriageResult> {
  const strictness: LinkedInRelevanceStrictness = options.strictness || "balanced";
  const threshold = getStrictnessThreshold(strictness);
  const allQueries = options.plan ? planTerms(options.plan) : [];
  const queries = [...options.queries, ...allQueries.filter((t) => !options.queries.includes(t))];

  // 1. Merge & deduplicate across queries + DB cache
  const mergeResult = mergeLinkedInCandidates(
    options.batches,
    options.existingIds,
    options.companyTitleKeys,
    options.companyTitleToJobId
  );
  const { discoveredRaw, skippedAlreadyInDb, known } = mergeResult;
  const isRemembered = options.isRememberedSkip;
  const rememberedSkipIds = isRemembered
    ? mergeResult.merged.filter((c) => isRemembered(c.job_id)).map((c) => c.job_id)
    : [];
  const rememberedSet = new Set(rememberedSkipIds);
  const merged = rememberedSet.size ? mergeResult.merged.filter((c) => !rememberedSet.has(c.job_id)) : mergeResult.merged;

  if (merged.length === 0) {
    return {
      winners: [],
      allTriaged: [],
      discoveredRaw,
      uniqueCandidates: 0,
      skippedAlreadyInDb,
      hardRejected: 0,
      llmTriageUsed: false,
      passedQualityFloor: 0,
      rejectedBelowFloor: 0,
      sampleRejections: [],
      known,
      rememberedSkipIds,
    };
  }

  // 2. Deterministic hard filters & baseline score
  const detScored = scoreCandidatesDeterministically(merged, {
    queries,
    baseResume: options.baseResume,
    dreamJobProfile: options.dreamJobProfile,
    strictness,
  });

  const hardRejectedList = detScored.filter((c) => c.hardRejected);
  const eligibleForLlm = detScored
    .filter((c) => !c.hardRejected)
    .sort((a, b) => {
      if (b.deterministicScore !== a.deterministicScore) {
        return b.deterministicScore - a.deterministicScore;
      }
      if (b.matchedQueries.length !== a.matchedQueries.length) {
        return b.matchedQueries.length - a.matchedQueries.length;
      }
      return a.bestQueryIndex - b.bestQueryIndex;
    });

  // 3. Optional chunked IDs-only LLM triage across ALL non-hard-rejected candidates
  let llmTriageUsed = false;
  const llmInput = eligibleForLlm.slice(0, MAX_CANDIDATES_FOR_LLM_TRIAGE);
  const runLlmChunk = options.llmTriager || triageLinkedInCandidatesWithLLM;

  if (options.useLlmTriage !== false && llmInput.length > 0) {
    const llmEvaluatedIds = new Set<string>();
    const llmKeepScore = new Map<string, number>();

    for (let offset = 0; offset < llmInput.length; offset += LLM_TRIAGE_CHUNK_SIZE) {
      const chunk = llmInput.slice(offset, offset + LLM_TRIAGE_CHUNK_SIZE);
      try {
        const keepIds = await runLlmChunk(
          chunk.map((c) => ({
            job_id: c.job_id,
            job_title: c.job_title ?? null,
            company: c.company ?? null,
            location: c.location ?? null,
            matchedQueries: c.matchedQueries,
          })),
          {
            queries,
            plan: options.plan,
            baseResume: options.baseResume,
            dreamJobProfile: options.dreamJobProfile,
            strictness,
          }
        );

        llmTriageUsed = true;
        for (const c of chunk) {
          llmEvaluatedIds.add(c.job_id);
        }

        const totalKept = Math.max(1, keepIds.length);
        keepIds.forEach((jid, idx) => {
          // Flat AI-approved baseline with tiny tiebreaker so query priority & deterministic alignment dominate rank
          const tiebreak = Math.round(4 - (idx / totalKept) * 4);
          llmKeepScore.set(jid, Math.max(threshold, 84 + tiebreak));
        });
      } catch (err: any) {
        console.warn(
          `[LinkedIn Triage] Batch LLM chunk (${offset + 1}-${offset + chunk.length}) unavailable (${err?.message || err}). Using deterministic scoring for this chunk.`
        );
      }
    }

    if (llmTriageUsed) {
      for (const candidate of eligibleForLlm) {
        if (!llmEvaluatedIds.has(candidate.job_id)) continue;

        const keepScore = llmKeepScore.get(candidate.job_id);
        if (typeof keepScore === "number") {
          candidate.llmScore = keepScore;
          candidate.finalScore = Math.min(
            100,
            Math.max(threshold, Math.round(keepScore * 0.6 + candidate.deterministicScore * 0.4))
          );
          candidate.passed = true;
          candidate.reason = "Kept by AI title triage";
          candidate.reasonCode = undefined;
        } else {
          candidate.llmScore = 15;
          candidate.finalScore = Math.min(candidate.deterministicScore, threshold - 1);
          candidate.passed = false;
          candidate.reason = "Filtered out by AI title triage";
          candidate.reasonCode = "ai_title_no";
        }
      }
    }
  }

  const allTriaged = [...eligibleForLlm, ...hardRejectedList];

  // 4. Strict quality floor & global ranking
  const winners = eligibleForLlm
    .filter((c) => c.passed)
    .sort((a, b) => {
      if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
      if (b.matchedQueries.length !== a.matchedQueries.length) {
        return b.matchedQueries.length - a.matchedQueries.length;
      }
      if (a.bestQueryIndex !== b.bestQueryIndex) {
        return a.bestQueryIndex - b.bestQueryIndex;
      }
      return a.bestSearchRank - b.bestSearchRank;
    });

  const rejectedList = allTriaged
    .filter((c) => !c.passed)
    .sort((a, b) => b.finalScore - a.finalScore);

  const sampleRejections: TriageRejectionSample[] = rejectedList
    .slice(0, MAX_REJECTION_SAMPLES)
    .map((r) => ({
      job_id: r.job_id,
      job_title: r.job_title ?? null,
      company: r.company ?? null,
      reason: r.reason,
      score: r.finalScore,
    }));

  return {
    winners,
    allTriaged,
    discoveredRaw,
    uniqueCandidates: merged.length,
    skippedAlreadyInDb,
    hardRejected: hardRejectedList.length,
    llmTriageUsed,
    passedQualityFloor: winners.length,
    rejectedBelowFloor: rejectedList.length,
    sampleRejections,
    known,
    rememberedSkipIds,
  };
}
