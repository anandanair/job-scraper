import "./load-env";
import fs from "node:fs";

import type { JobLikeCheck, ScoreBreakdown } from "../src/types";
import { MIN_PART } from "../src/lib/scoring";
import { compareScores, countLikes, evenSample, type ScorePair } from "../src/lib/scoring/compare";
import {
  evaluateScoreableJob,
  loadBaseResumeText,
  loadScoringSettings,
  SCORE_JOB_COLUMNS,
  type ScoreableJob,
} from "../src/lib/scoring/score-one";
import { createSupabaseStaticClient } from "../src/utils/supabase/server";

/**
 * Compares the old and new scoring rules on jobs scored before search plans existed. Uses one AI
 * call per job and changes nothing in the database.
 *
 *   npx tsx scripts/rescore-baseline.ts [--limit 100] [--since 2026-12-21] [--until 2027-01-04]
 *                                       [--out result.json] [--dry-run]
 *
 * Needs an approved plan and a database with the baseline jobs, such as a restored backup.
 * Company research is left out even in dream mode, because looking a company up saves it.
 */
const PAGE = 500;
const MAX_FAILURES_IN_A_ROW = 5;

type OldJob = ScoreableJob & { total_score: number | null; resume_score: number; score_breakdown: ScoreBreakdown | null; scored_at: string | null };

function option(name: string): string | undefined {
  const args = process.argv.slice(2);
  const i = args.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return undefined;
  return args[i].includes("=") ? args[i].slice(args[i].indexOf("=") + 1) : args[i + 1];
}

function day(name: string): string | undefined {
  const value = option(name);
  if (value !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`--${name} needs a date like 2026-12-21.`);
  return value;
}

/** Jobs with a score from the old rules on the master resume, oldest first. */
async function loadOldJobs(supabase: ReturnType<typeof createSupabaseStaticClient>, since?: string, until?: string): Promise<OldJob[]> {
  const found: OldJob[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabase
      .from("jobs")
      .select(`${SCORE_JOB_COLUMNS}, total_score, resume_score, score_breakdown, scored_at`)
      .not("resume_score", "is", null)
      .not("description", "is", null)
      .eq("resume_score_stage", "initial"); // a tailored resume changes the score
    if (since) query = query.gte("scored_at", since);
    if (until) query = query.lt("scored_at", until);
    const { data, error } = await query.order("scored_at", { ascending: true }).order("job_id", { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw new Error(`Could not read the jobs: ${error.message}`);
    const rows = (data || []) as unknown as OldJob[];
    // Jobs scored with a plan always have a list of checked limits.
    found.push(...rows.filter((j) => !Array.isArray(j.score_breakdown?.limits)));
    if (rows.length < PAGE) return found;
  }
}

async function main() {
  const limit = Number(option("limit") ?? 100);
  if (!Number.isInteger(limit) || limit < 1) throw new Error("--limit needs a whole number above 0.");
  const [since, until, out] = [day("since"), day("until"), option("out")];

  const supabase = createSupabaseStaticClient();
  const settings = await loadScoringSettings(supabase);
  if (settings.planVersion === null) throw new Error("Approve your search plan in the app first.");
  const jobs = await loadOldJobs(supabase, since, until);
  const sample = evenSample(jobs, limit);
  console.log(`${jobs.length} jobs have an old score; comparing ${sample.length} of them with ${settings.model} and plan version ${settings.planVersion}.`);
  if (process.argv.includes("--dry-run") || sample.length === 0) return;

  const context = {
    supabase,
    baseResumeText: await loadBaseResumeText(supabase),
    plan: { ...settings.plan, dreamMode: false },
    planVersion: settings.planVersion,
    companyIntelMemo: new Map(),
  };
  const pairs: (ScorePair & { job_id: string; job_title: string; canGetIt: number; whatYouWant: number | null; likes: JobLikeCheck[] })[] = [];
  let failed = 0;
  let failuresInARow = 0;
  for (const [i, job] of sample.entries()) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, settings.delayMs));
    const result = await evaluateScoreableJob(context, job).catch((err) => {
      console.warn(`  ⚠ ${job.job_id}: ${(err as Error)?.message || err}`);
      return null;
    });
    if (!result) {
      failed++;
      if (++failuresInARow >= MAX_FAILURES_IN_A_ROW) {
        console.warn(`Stopped after ${MAX_FAILURES_IN_A_ROW} failures in a row. The numbers below cover only the jobs before that.`);
        break;
      }
      continue;
    }
    failuresInARow = 0;
    const pair = {
      job_id: job.job_id,
      job_title: job.job_title,
      oldScore: job.total_score ?? job.resume_score,
      newScore: result.total_score,
      canGetIt: result.resume_score,
      whatYouWant: result.dream_score,
      likes: result.score_breakdown.likes ?? [],
      breaksLimit: result.score_breakdown.limits?.some((l) => l.status === "broken") ?? false,
      weakPart: result.resume_score < MIN_PART || (result.dream_score ?? 100) < MIN_PART,
    };
    pairs.push(pair);
    console.log(`  ${i + 1}/${sample.length} ${pair.oldScore} → ${pair.newScore} (can get it ${pair.canGetIt}, what you want ${pair.whatYouWant ?? "–"})${pair.breaksLimit ? " breaks a limit" : ""} · ${job.job_title}`);
  }

  const c = compareScores(pairs);
  console.log(`
Compared ${c.jobs} jobs${failed ? ` (${failed} couldn't be scored)` : ""}
  Good matches with the old rules: ${c.oldGood} (${c.oldRate}%)
  Good matches with the new rules: ${c.newGood} (${c.newRate}%)
  No longer good: ${c.lost.total} (${c.lost.breaksLimit} break a limit, ${c.lost.weakPart} too low on one part, ${c.lost.other} lower overall)
  Newly good: ${c.gained}`);
  const likes = countLikes(pairs.map((p) => p.likes));
  if (likes.length) console.log("\nWhat you'd like, in these jobs:");
  for (const l of likes) console.log(`  ${l.like}: ${l.yes} yes, ${l.no} no, ${l.unknown} not mentioned`);
  if (out) {
    fs.writeFileSync(out, JSON.stringify({ model: settings.model, planVersion: settings.planVersion, comparison: c, likes, failed, jobs: pairs }, null, 2));
    console.log(`Details saved to ${out}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("ERROR:", (err as Error)?.message || err);
    process.exit(1);
  });
