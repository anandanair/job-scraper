/**
 * Scoring one job against the master resume: shared by the batch scorer (scripts/score-jobs.ts),
 * the first-run worker (scripts/first-run.ts), which scores jobs one by one as they are found, and
 * the spot check of skipped jobs (evaluate without saving, then save only good matches).
 */
import fs from "fs";
import path from "path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatResumeToText, evaluateJobFit } from "@/lib/llm";
import { getCompanyIntelligence } from "@/lib/company-intel";
import { validateLLMSettings } from "@/lib/llm/gateway";
import { overlayRealAiSettingsIfDemo } from "@/lib/demo/aiSettings";
import { loadRunPlan } from "@/lib/plan/run-plan";
import type { SearchPlan } from "@/lib/plan/types";
import { Resume } from "@/types";

/** Failed scoring attempts after which a job leaves the automatic queue (manual rescore still works). */
export const MAX_SCORE_ATTEMPTS = 5;
/** Consecutive failures that abort a run (provider outage / bad key), so attempts are not burned queue-wide. */
export const MAX_CONSECUTIVE_FAILURES = 3;

/** Columns a job row needs for scoring. */
export const SCORE_JOB_COLUMNS =
  "job_id, job_title, company, description, level, location, application_url, salary_min, salary_max, salary_currency, salary_period, is_interested";

export interface ScoreableJob {
  job_id: string;
  job_title: string;
  company: string;
  description: string;
  level?: string | null;
  location?: string | null;
  application_url?: string | null;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  salary_period?: string | null;
}

export interface ScoringSettings {
  /** Raw app_settings row (AI + scoring fields). */
  dbSettings: Record<string, any> | null;
  provider: string;
  model: string;
  delayMs: number;
  /** What the user wants: every job is scored against it as well as the resume. */
  plan: SearchPlan;
  planVersion: number | null;
}

export interface ScoringContext extends ScoringSettings {
  supabase: SupabaseClient;
  baseResumeText: string;
  /** jobs.scored_at exists (migration 20261218_02_jobs_scored_at). */
  hasScoredAtColumn: boolean;
  /** jobs.score_attempts exists (migration 20261212_02_job_score_attempts). */
  attemptTracking: boolean;
  dryRun?: boolean;
  /** Bypass the company-intel cache (manual --force / --rescore). */
  refreshCompanyIntel?: boolean;
  companyIntelMemo: Map<string, any>;
}

export interface ScoreJobResult {
  ok: boolean;
  totalScore?: number;
  error?: string;
}

/** Loads the AI settings and the search plan the scorer needs. Throws when the plan can't be read. */
export async function loadScoringSettings(supabase: SupabaseClient): Promise<ScoringSettings> {
  const { data: rawSettings } = await supabase
    .from("app_settings")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  // In a demo, AI calls use the user's real AI settings (see lib/demo/aiSettings.ts).
  const dbSettings = await overlayRealAiSettingsIfDemo(rawSettings as Record<string, any> | null);

  const validated = validateLLMSettings({
    provider: dbSettings?.llm_provider,
    model: dbSettings?.llm_model,
    apiKey: dbSettings?.llm_api_key,
    baseUrl: dbSettings?.llm_base_url,
  });

  const { plan, version } = await loadRunPlan(supabase, rawSettings);

  return {
    dbSettings: dbSettings ?? null,
    provider: validated.provider,
    model: validated.model,
    delayMs: (dbSettings?.llm_request_delay_seconds ?? 8) * 1000,
    plan,
    planVersion: version,
  };
}

/** Master resume as plain text, from the database or a local resume.json. Throws when there is none. */
export async function loadBaseResumeText(supabase: SupabaseClient): Promise<string> {
  let baseResume: Resume | null = null;
  const { data: dbResume } = await supabase
    .from("base_resume")
    .select("resume_data")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (dbResume?.resume_data) {
    baseResume = dbResume.resume_data as Resume;
    console.log("✓ Loaded base resume from Supabase database.");
  } else {
    const localCandidates = [
      path.resolve(process.cwd(), "resume.json"),
      path.resolve(process.cwd(), "..", "resume.json"),
    ];
    for (const cand of localCandidates) {
      if (fs.existsSync(/*turbopackIgnore: true*/ cand)) {
        baseResume = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ cand, "utf-8"));
        console.log(`✓ Loaded base resume from local file: ${cand}`);
        break;
      }
    }
  }

  if (!baseResume) {
    const errorMsg = "No base resume found in Supabase or locally. Please parse a resume first.";
    console.error(`ERROR: ${errorMsg}`);
    throw new Error(errorMsg);
  }
  return formatResumeToText(baseResume);
}

/** Checks which optional scoring columns the database has (older databases may lack them). */
export async function probeScoringColumns(
  supabase: SupabaseClient
): Promise<{ hasScoredAtColumn: boolean; attemptTracking: boolean }> {
  const [scoredAt, attempts] = await Promise.all([
    supabase.from("jobs").select("scored_at").limit(1),
    supabase.from("jobs").select("score_attempts").limit(1),
  ]);
  return {
    hasScoredAtColumn: !(scoredAt.error && /scored_at/i.test(scoredAt.error.message || "")),
    attemptTracking: !(attempts.error && /score_attempts/i.test(attempts.error.message || "")),
  };
}

/** Counts a failed attempt so jobs that keep failing leave the automatic queue. */
export async function recordScoreFailure(ctx: ScoringContext, jobId: string, message: string): Promise<void> {
  if (ctx.dryRun || !ctx.attemptTracking) return;
  const { data: row } = await ctx.supabase.from("jobs").select("score_attempts").eq("job_id", jobId).maybeSingle();
  await ctx.supabase
    .from("jobs")
    .update({
      score_attempts: (Number(row?.score_attempts) || 0) + 1,
      last_score_error: message.slice(0, 500),
    })
    .eq("job_id", jobId);
}

export type JobEvaluation = NonNullable<Awaited<ReturnType<typeof evaluateJobFit>>>;

/** What evaluating a job needs: no write access or attempt tracking. */
export type EvaluationContext = Pick<
  ScoringContext,
  "supabase" | "baseResumeText" | "plan" | "planVersion" | "refreshCompanyIntel" | "companyIntelMemo"
>;

/** Company research, when dream mode is on: once per company per run. */
async function companyIntelFor(ctx: EvaluationContext, job: ScoreableJob) {
  if (!ctx.plan.dreamMode || !job.company) return null;
  const memoKey = job.company.trim().toLowerCase();
  if (ctx.companyIntelMemo.has(memoKey)) return ctx.companyIntelMemo.get(memoKey);
  try {
    const intel = await getCompanyIntelligence(
      job.company,
      job.location || ctx.plan.locations[0]?.name || "",
      ctx.supabase,
      Boolean(ctx.refreshCompanyIntel),
      { applicationUrl: job.application_url, jobTitle: job.job_title }
    );
    ctx.companyIntelMemo.set(memoKey, intel);
    return intel;
  } catch (intelErr: any) {
    console.warn(`  ⚠ Could not fetch company intel for ${job.company}:`, intelErr.message);
    return null;
  }
}

/**
 * Scores one job against the resume without saving anything. Returns null when the AI gave no
 * usable result; throws on provider errors. Used by the scorer, the spot check and "Check this job".
 */
export async function evaluateScoreableJob(ctx: EvaluationContext, job: ScoreableJob): Promise<JobEvaluation | null> {
  const companyIntel = await companyIntelFor(ctx, job);
  return evaluateJobFit(
    ctx.baseResumeText,
    {
      job_id: job.job_id,
      job_title: job.job_title,
      company: job.company,
      level: job.level,
      location: job.location,
      description: job.description,
      salary_min: job.salary_min,
      salary_max: job.salary_max,
      salary_currency: job.salary_currency,
      salary_period: job.salary_period,
    },
    ctx.plan,
    companyIntel,
    ctx.planVersion
  );
}

/** The jobs columns a successful evaluation writes. */
export function buildScoreUpdate(
  evalResult: JobEvaluation,
  columns: { hasScoredAtColumn: boolean; attemptTracking: boolean },
  now: Date = new Date()
): Record<string, unknown> {
  return {
    resume_score: evalResult.resume_score,
    dream_score: evalResult.dream_score,
    total_score: evalResult.total_score,
    score_breakdown: evalResult.score_breakdown,
    resume_score_stage: "initial",
    ...(columns.hasScoredAtColumn ? { scored_at: now.toISOString() } : {}),
    ...(columns.attemptTracking ? { score_attempts: 0, last_score_error: null } : {}),
  };
}

/** Scores one job and saves the result (or records the failure). Never throws. */
export async function scoreAndSaveJob(ctx: ScoringContext, job: ScoreableJob): Promise<ScoreJobResult> {
  try {
    const evalResult = await evaluateScoreableJob(ctx, job);

    if (evalResult === null) {
      const message = "AI evaluation returned no usable result";
      console.warn(`  ⚠ Could not determine score for job ${job.job_id}`);
      await recordScoreFailure(ctx, job.job_id, message);
      return { ok: false, error: message };
    }

    const broken = evalResult.score_breakdown.limits?.filter((l) => l.status === "broken") ?? [];
    const scoreLabel =
      `Can get it: ${evalResult.resume_score} | Wants it: ${evalResult.dream_score ?? "not judged"}` +
      (broken.length ? ` | Breaks: ${broken.map((l) => l.limit).join("; ")}` : "");

    if (ctx.dryRun) {
      console.log(`  [Dry-Run] Evaluated: Overall: ${evalResult.total_score}/100 (${scoreLabel}).`);
      return { ok: true, totalScore: evalResult.total_score };
    }

    const { error: updateError } = await ctx.supabase
      .from("jobs")
      .update(buildScoreUpdate(evalResult, ctx))
      .eq("job_id", job.job_id);

    if (updateError) {
      console.error(`Failed to update score in Supabase for ${job.job_id}:`, updateError.message);
      return { ok: false, error: updateError.message };
    }
    console.log(`  ✓ Overall: ${evalResult.total_score}/100 (${scoreLabel}) saved.`);
    return { ok: true, totalScore: evalResult.total_score };
  } catch (err: any) {
    const message = err?.message || String(err);
    console.error(`  ✗ Error scoring job ${job.job_id}:`, message);
    await recordScoreFailure(ctx, job.job_id, message);
    return { ok: false, error: message };
  }
}
