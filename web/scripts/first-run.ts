/**
 * Quick first batch after setup.
 *
 * Runs every chosen job site at the same time with small limits (LinkedIn gets its first few
 * searches and a handful of job pages), saves each job the moment it is found, and scores jobs
 * one by one alongside the scraping. Live progress goes to automation_runs.metrics.progress
 * for the "Finding your first jobs" screen. The normal pipeline runs right after this
 * (see run-scheduled-pipeline.ts --first-run) and fills in the rest of today's allowance.
 */
import "./load-env";

import { createSupabaseStaticClient } from "../src/utils/supabase/server";
import {
  loadScraperSettings,
  loadBaseResumeForScraper,
  runLinkedInGlobalFunnel,
  runCareersFutureGlobalFunnel,
  scrapeTargetCompanies,
  fetchRemoteOkJobs,
  getExistingJobsCache,
  saveJobsToSupabase,
  countScrapedToday,
  SAFE_MAX_SCRAPE_PER_SOURCE,
  ScrapedJob,
  SourceProgressEvent,
} from "../src/lib/scraper";
import { isPausedForPlan } from "../src/lib/plan/gate";
import { markTermsRun } from "../src/lib/plan/term-runs";
import { withTelemetry, TelemetryContext } from "../src/lib/telemetry";
import { remainingToday, resolveDailyLimits } from "../src/lib/daily-limits";
import { scoredToday } from "../src/lib/scoring/daily-usage";
import { friendlyRunError } from "../src/lib/setup/firstRun";
import {
  CAREERS_FUTURE_TIMING,
  FAST_SITE_TIMING,
  FIRST_RUN_SITE_LABELS,
  FirstRunProgress,
  FirstRunSiteId,
  SiteProgress,
  SiteTiming,
  applySiteEvent,
  estimateRemainingMs,
  linkedInTiming,
} from "../src/lib/setup/firstRunProgress";
import {
  MAX_CONSECUTIVE_FAILURES,
  ScoreableJob,
  ScoringContext,
  loadBaseResumeText,
  loadScoringSettings,
  probeScoringColumns,
  scoreAndSaveJob,
} from "../src/lib/scoring/score-one";
import { RUN_ITEMS_MAX } from "../src/lib/activity/stepProgress";
import { createRunRecorder, finishRunRecorder } from "../src/lib/sightings/run";

/** Jobs the quick batch aims for in total. */
const FIRST_BATCH_TARGET = 10;
/** Jobs per site in the quick batch. */
const PER_SITE_LIMIT = 5;
/** Searches per site in the quick batch (the first ones are the user's top picks). */
const MAX_QUERIES = 3;
/** Assumed AI call time before the first score is measured. */
const ASSUMED_SCORE_CALL_MS = 10_000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toScoreable(job: ScrapedJob): ScoreableJob {
  return {
    job_id: String(job.job_id),
    job_title: job.job_title || "",
    company: job.company || "",
    description: job.description || "",
    level: job.level,
    location: job.location,
    application_url: job.application_url,
    salary_min: job.salary_min,
    salary_max: job.salary_max,
    salary_currency: job.salary_currency,
    salary_period: job.salary_period,
  };
}

async function runFirstRun(ctx: TelemetryContext) {
  console.log("=== Quick first batch after setup ===");
  const supabase = createSupabaseStaticClient();
  const settings = await loadScraperSettings(supabase);
  const sources = new Set(settings.scrapingSources);

  const linkedinQueries = settings.linkedinQueries.slice(0, MAX_QUERIES);
  const cfQueries = settings.careersFutureQueries.slice(0, MAX_QUERIES);
  const allQueries = settings.allTerms;
  const companies = settings.targetAtsCompanies || [];

  // ---- Progress state --------------------------------------------------------------------
  const sites: SiteProgress[] = [];
  const addSite = (id: FirstRunSiteId, searches: number, skipReason: string | null) => {
    if (!sources.has(id)) return;
    sites.push({
      id,
      label: FIRST_RUN_SITE_LABELS[id],
      state: skipReason ? "skipped" : "queued",
      error: skipReason,
      found: 0,
      searchesLeft: skipReason ? 0 : searches,
      pagesLeft: skipReason ? 0 : PER_SITE_LIMIT,
    });
  };
  addSite("linkedin", linkedinQueries.length, linkedinQueries.length ? null : "No search words in your plan");
  addSite("careers_future", cfQueries.length, cfQueries.length ? null : "No search words in your plan");
  addSite("ats", 1, companies.length ? null : "No companies added");
  addSite("remote_ok", 1, allQueries.length ? null : "No search words in your plan");
  const site = (id: FirstRunSiteId) => sites.find((s) => s.id === id)!;

  const timings: Partial<Record<FirstRunSiteId, SiteTiming>> = {
    linkedin: linkedInTiming(settings.linkedinConfig),
    careers_future: CAREERS_FUTURE_TIMING,
    ats: FAST_SITE_TIMING,
    remote_ok: FAST_SITE_TIMING,
  };

  const progress: FirstRunProgress = {
    phase: "searching",
    target: FIRST_BATCH_TARGET,
    saved: 0,
    scored: 0,
    scoreFailed: 0,
    scoringError: null,
    etaAt: null,
    updatedAt: new Date().toISOString(),
    sites,
    items: [],
  };

  // ---- Scoring setup (scraping still runs if this fails) ----------------------------------
  let scoring: ScoringContext | null = null;
  let scoreBudget = 0;
  try {
    const scoringSettings = await loadScoringSettings(supabase);
    const columns = await probeScoringColumns(supabase);
    const dailyLimit = resolveDailyLimits(scoringSettings.dbSettings as Parameters<typeof resolveDailyLimits>[0]).jobs;
    const { count: doneToday } = await scoredToday(supabase, scoringSettings.dbSettings?.schedule_timezone);
    scoreBudget = remainingToday(dailyLimit, doneToday);
    scoring = {
      ...scoringSettings,
      ...columns,
      supabase,
      baseResumeText: await loadBaseResumeText(supabase),
      companyIntelMemo: new Map<string, any>(),
    };
    if (scoreBudget === 0) {
      progress.scoringError = "Today's scoring limit is reached. New jobs will be scored tomorrow.";
    }
    console.log(`[FirstRun] Scoring with ${scoring.provider} / ${scoring.model}; up to ${scoreBudget} job(s).`);
  } catch (err: any) {
    progress.scoringError = friendlyRunError(err?.message);
    console.warn("[FirstRun] Scoring is unavailable:", err?.message || err);
  }

  const scoreTimes: number[] = [];
  const msPerScore = () => {
    const call = scoreTimes.length
      ? scoreTimes.reduce((a, b) => a + b, 0) / scoreTimes.length
      : ASSUMED_SCORE_CALL_MS;
    return call + (scoring?.delayMs ?? 0);
  };
  const scoringOff = () => !scoring || scoreBudget <= 0 || Boolean(progress.scoringError);

  const queue: ScoreableJob[] = [];
  let sitesDone = false;
  let scoringBusy = false;
  /** Raw error from the last site that failed (kept for the run row; the UI maps it to plain words). */
  let lastSiteError: string | null = null;
  const publish = () => {
    const remaining = estimateRemainingMs({
      sites,
      timings,
      unscored: queue.length + (scoringBusy ? 1 : 0),
      msPerScore: msPerScore(),
      scoringOff: scoringOff(),
    });
    progress.etaAt = new Date(Date.now() + remaining).toISOString();
    progress.updatedAt = new Date().toISOString();
    ctx.setMetrics({
      progress: { ...progress, sites: sites.map((s) => ({ ...s })), items: progress.items.map((i) => ({ ...i })) },
    });
  };

  // ---- Saving jobs as they arrive ---------------------------------------------------------
  const saveOne = async (id: FirstRunSiteId, job: ScrapedJob) => {
    const saved = await saveJobsToSupabase(supabase, [job]);
    const s = site(id);
    s.pagesLeft = Math.max(0, s.pagesLeft - 1);
    if (saved > 0) {
      s.found += 1;
      progress.saved += 1;
      progress.items = [
        { id: String(job.job_id), title: job.job_title, company: job.company, state: "done" as const, note: s.label },
        ...progress.items,
      ].slice(0, RUN_ITEMS_MAX);
      if (!scoringOff()) queue.push(toScoreable(job));
    }
    publish();
  };

  const onProgress = (id: FirstRunSiteId) => (e: SourceProgressEvent) => {
    applySiteEvent(site(id), e);
    publish();
  };

  /** A site's work may report why it stopped early (e.g. LinkedIn asked us to slow down). */
  type SiteOutcome = void | { stopReason?: string };
  const runSite = async (id: FirstRunSiteId, work: (limit: number) => Promise<SiteOutcome>, providers: string[], dailyCap: number) => {
    const s = site(id);
    if (s.state === "skipped") return;
    s.state = "searching";
    s.detail = "Starting";
    publish();
    try {
      const cap = Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, dailyCap);
      const left = Math.max(0, cap - (await countScrapedToday(supabase, providers)));
      const limit = Math.min(PER_SITE_LIMIT, left);
      if (limit === 0) {
        s.state = "skipped";
        s.error = "Today's limit for this site is reached";
        s.searchesLeft = 0;
        s.pagesLeft = 0;
        return;
      }
      s.pagesLeft = limit;
      const outcome = await work(limit);
      const stopReason = outcome ? outcome.stopReason : undefined;
      s.state = stopReason && s.found === 0 ? "skipped" : "done";
      if (stopReason) s.error = stopReason;
    } catch (err: any) {
      const message = err?.message || String(err);
      console.error(`[FirstRun] ${s.label} failed:`, message);
      lastSiteError = message;
      s.state = "failed";
      s.error = friendlyRunError(message);
    } finally {
      s.detail = null;
      s.searchesLeft = 0;
      s.pagesLeft = 0;
      publish();
    }
  };

  const needsResume = sources.has("linkedin") || sources.has("careers_future");
  const baseResume = needsResume ? await loadBaseResumeForScraper(supabase) : null;
  const caps = settings.maxJobsPerSearch;
  const strictness = settings.linkedinConfig.relevanceStrictness || "balanced";
  const recorder = createRunRecorder(settings, [...sources], baseResume);

  const siteWork: Promise<void>[] = [
    runSite(
      "linkedin",
      async (limit) => {
        const result = await runLinkedInGlobalFunnel({
          queries: linkedinQueries,
          plan: settings.plan,
          lookbacks: settings.linkedinLookbacks,
          location: settings.linkedinConfig.location,
          supabase,
          config: settings.linkedinConfig,
          dailyCap: Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, caps.daily_scrape_linkedin ?? 15),
          remainingQuota: limit,
          baseResume,
          dreamJobProfile: settings.dreamJobProfile,
          useLlmTriage: Boolean(settings.hasLlmApiKey),
          hooks: { recorder, onJob: (job) => saveOne("linkedin", job), onProgress: onProgress("linkedin") },
        });
        await markTermsRun(supabase, "linkedin", result.searchedTerms ?? []);
        return { stopReason: result.blocked?.message };
      },
      ["linkedin"],
      caps.daily_scrape_linkedin ?? 15
    ),
    runSite(
      "careers_future",
      async (limit) => {
        await runCareersFutureGlobalFunnel({
          queries: cfQueries,
          plan: settings.plan,
          supabase,
          config: settings.careersFutureConfig,
          remainingQuota: limit,
          baseResume,
          dreamJobProfile: settings.dreamJobProfile,
          strictness,
          useLlmTriage: Boolean(settings.hasLlmApiKey),
          hooks: { recorder, onJob: (job) => saveOne("careers_future", job), onProgress: onProgress("careers_future") },
        });
        await markTermsRun(supabase, "careers_future", cfQueries);
      },
      ["careers_future"],
      caps.daily_scrape_careers_future ?? 15
    ),
    runSite(
      "ats",
      async (limit) => {
        site("ats").detail = `Checking ${companies.length} ${companies.length === 1 ? "company" : "companies"}`;
        publish();
        const jobs = await scrapeTargetCompanies(companies, allQueries, limit, await getExistingJobsCache(supabase), recorder);
        site("ats").searchesLeft = 0;
        site("ats").pagesLeft = jobs.length;
        for (const job of jobs) await saveOne("ats", job);
      },
      ["greenhouse", "lever", "ashby"],
      caps.daily_scrape_ats ?? 10
    ),
    runSite(
      "remote_ok",
      async (limit) => {
        site("remote_ok").detail = "Checking remote jobs";
        publish();
        const favoriteTech = settings.dreamJobProfile?.favorite_tech_stack || [];
        const jobs = await fetchRemoteOkJobs(allQueries, limit, favoriteTech, await getExistingJobsCache(supabase), recorder);
        site("remote_ok").searchesLeft = 0;
        site("remote_ok").pagesLeft = jobs.length;
        for (const job of jobs) await saveOne("remote_ok", job);
      },
      ["remote_ok"],
      caps.daily_scrape_remote_ok ?? 10
    ),
  ];

  // ---- Scoring alongside the scraping ------------------------------------------------------
  const scorer = (async () => {
    let consecutiveFailures = 0;
    while (true) {
      if (scoringOff()) return;
      const job = queue.shift();
      if (!job) {
        if (sitesDone) return;
        await sleep(500);
        continue;
      }
      scoringBusy = true;
      console.log(`[FirstRun] Scoring "${job.job_title}" at "${job.company}" (${job.job_id})`);
      const started = Date.now();
      const result = await scoreAndSaveJob(scoring!, job);
      scoringBusy = false;
      const item = progress.items.find((i) => i.id === job.job_id);
      if (item) {
        if (result.ok) item.score = result.totalScore ?? null;
        else item.state = "failed";
      }
      if (result.ok) {
        scoreTimes.push(Date.now() - started);
        progress.scored += 1;
        scoreBudget -= 1;
        consecutiveFailures = 0;
        if (scoreBudget <= 0) {
          progress.scoringError = "Today's scoring limit is reached. New jobs will be scored tomorrow.";
        }
      } else {
        progress.scoreFailed += 1;
        consecutiveFailures += 1;
        if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          progress.scoringError = friendlyRunError(result.error);
          console.error(`[FirstRun] ${consecutiveFailures} scoring failures in a row; stopping scoring.`);
        }
      }
      publish();
      if (!scoringOff() && (queue.length > 0 || !sitesDone)) await sleep(scoring!.delayMs);
    }
  })();

  publish();
  await Promise.allSettled(siteWork);
  sitesDone = true;
  const funnel = await finishRunRecorder(recorder, supabase, ctx.runId, false);
  if (queue.length > 0 && !scoringOff()) {
    progress.phase = "scoring";
    publish();
  }
  await scorer;

  progress.phase = "done";
  progress.etaAt = null;
  progress.updatedAt = new Date().toISOString();
  ctx.setMetrics({
    progress: { ...progress, sites: sites.map((s) => ({ ...s })) },
    jobs_saved: progress.saved,
    jobs_scored: progress.scored,
    funnel,
  });

  const failed = sites.filter((s) => s.state === "failed");
  ctx.setSummary(
    `Quick first batch: ${progress.saved} new job(s) found, ${progress.scored} scored` +
      (failed.length ? `; ${failed.map((s) => s.label).join(", ")} failed.` : ".")
  );
  console.log(`[FirstRun] Done: ${progress.saved} saved, ${progress.scored} scored.`);

  // Nothing found and a site broke: report it as a failed run so the screen can explain why.
  if (progress.saved === 0 && failed.length > 0) {
    throw new Error(lastSiteError || "The job search failed.");
  }
}

async function main() {
  if ((await isPausedForPlan(createSupabaseStaticClient())).paused) return;
  await withTelemetry({ workflowName: "First Jobs (Setup)", workflowId: "first_run" }, runFirstRun);
}

main().catch((err) => {
  console.error("Fatal error in first run:", err);
  process.exit(1);
});
