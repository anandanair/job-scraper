import "./load-env";
import { isDataMovedAway } from "../src/lib/system/cloudGate";
import { isPausedForPlan } from "../src/lib/plan/gate";
import { markTermsRun } from "../src/lib/plan/term-runs";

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
  LinkedInFunnelMetrics,
  LinkedInBlockInfo,
} from "../src/lib/scraper";
import { withTelemetry } from "../src/lib/telemetry";
import { createRunRecorder, finishRunRecorder } from "../src/lib/sightings/run";
import { spotCheckSkippedJobs } from "../src/lib/sightings/spot-check-run";
import {
  CAREERS_FUTURE_TIMING,
  FAST_SITE_TIMING,
  FIRST_RUN_SITE_LABELS,
  FirstRunSiteId,
  SiteProgress,
  SiteTiming,
  applySiteEvent,
  linkedInTiming,
  siteRemainingMs,
} from "../src/lib/setup/firstRunProgress";
import { ActivityItem, RUN_ITEMS_MAX, StepProgress } from "../src/lib/activity/stepProgress";

interface CliArgs {
  source?: "all" | "linkedin" | "careers_future" | "ats" | "remote_ok";
  query?: string;
  limit?: number;
  dryRun?: boolean;
  force?: boolean;
}

function parseCliArgs(): CliArgs {
  const args = process.argv.slice(2);
  const result: CliArgs = {};
  const positional: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--dry-run") {
      result.dryRun = true;
    } else if (arg === "--force" || arg === "-f" || arg === "--ignore-daily-cap" || arg === "--bypass-schedule") {
      result.force = true;
    } else if (arg.startsWith("--source=")) {
      const src = arg.split("=")[1].toLowerCase() as CliArgs["source"];
      if (["all", "linkedin", "careers_future", "ats", "remote_ok"].includes(src || "")) {
        result.source = src;
      }
    } else if (arg === "--source" && args[i + 1]) {
      const src = args[++i].toLowerCase() as CliArgs["source"];
      if (["all", "linkedin", "careers_future", "ats", "remote_ok"].includes(src || "")) {
        result.source = src;
      }
    } else if (arg.startsWith("--query=")) {
      result.query = arg.slice("--query=".length);
    } else if (arg === "--query" && args[i + 1]) {
      result.query = args[++i];
    } else if (arg.startsWith("--limit=")) {
      const lim = parseInt(arg.split("=")[1], 10);
      if (!isNaN(lim) && lim > 0) {
        result.limit = lim;
      }
    } else if (arg === "--limit" && args[i + 1]) {
      const lim = parseInt(args[++i], 10);
      if (!isNaN(lim) && lim > 0) {
        result.limit = lim;
      }
    } else if (!arg.startsWith("-")) {
      positional.push(arg);
    }
  }

  // Positional fallback in case an outer runner or npm strips flag keys
  if (positional.length > 0) {
    for (const p of positional) {
      const lower = p.toLowerCase();
      if (!result.force && (lower === "--force" || lower === "-f" || lower === "force")) {
        result.force = true;
      } else if (!result.source && (lower === "linkedin" || lower === "careers_future" || lower === "ats" || lower === "remote_ok" || lower === "all")) {
        result.source = lower as CliArgs["source"];
      } else if (!result.limit && /^\d+$/.test(p)) {
        result.limit = parseInt(p, 10);
      } else if (!result.query) {
        result.query = p;
      }
    }
  }

  return result;
}

async function runScraper(ctx?: any) {
  console.log("=================================================================");
  console.log("       Shortlisted Autonomous Job Scraper (TypeScript Engine)       ");
  console.log("=================================================================\n");

  const cli = parseCliArgs();
  console.log(`[CLI] Options: source=${cli.source ?? "all (configured)"}, query=${cli.query ? `"${cli.query}"` : "all (configured)"}, limit=${cli.limit ?? "default"}, dryRun=${Boolean(cli.dryRun)}, force=${Boolean(cli.force)}`);
  const supabase = createSupabaseStaticClient();

  // Load dynamic configuration from Supabase app_settings (or defaults if unconfigured)
  const settings = await loadScraperSettings(supabase);

  // Determine active sources
  let activeSources: string[] = [];
  if (cli.source && cli.source !== "all") {
    activeSources = [cli.source];
  } else {
    activeSources = settings.scrapingSources;
  }

  console.log(`Active Scraping Sources: ${activeSources.join(", ")}`);
  if (cli.dryRun) {
    console.log("Mode: DRY-RUN (Jobs will be extracted and displayed but not upserted to database)");
  }

  // ---- Live progress for the Live activity panel (sites run one after another) ----
  const SITE_IDS: FirstRunSiteId[] = ["linkedin", "careers_future", "ats", "remote_ok"];
  const sites: SiteProgress[] = SITE_IDS.filter((id) => activeSources.includes(id)).map((id) => ({
    id,
    label: FIRST_RUN_SITE_LABELS[id],
    state: "queued",
    found: 0,
    searchesLeft: id === "linkedin" ? settings.linkedinQueries.length : id === "careers_future" ? settings.careersFutureQueries.length : 1,
    pagesLeft: 0,
  }));
  const site = (id: FirstRunSiteId) => sites.find((x) => x.id === id);
  const timings: Partial<Record<FirstRunSiteId, SiteTiming>> = {
    linkedin: linkedInTiming(settings.linkedinConfig),
    careers_future: CAREERS_FUTURE_TIMING,
  };
  // Plan each site's job pages up front (today's remaining allowance), so the time left counts
  // sites that haven't started yet. Company boards and RemoteOK read all jobs in one request.
  const PAGE_PLAN: Partial<Record<FirstRunSiteId, { key: string; fallback: number; providers: string[] }>> = {
    linkedin: { key: "daily_scrape_linkedin", fallback: 15, providers: ["linkedin"] },
    careers_future: { key: "daily_scrape_careers_future", fallback: 15, providers: ["careers_future"] },
  };
  for (const x of sites) {
    const plan = PAGE_PLAN[x.id];
    if (!plan) continue;
    const cap = Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, settings.maxJobsPerSearch[plan.key] ?? plan.fallback);
    x.pagesLeft = cli.force
      ? cli.limit
        ? Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, cli.limit)
        : cap
      : Math.max(0, cap - (await countScrapedToday(supabase, plan.providers)));
  }
  const foundItems: ActivityItem[] = [];
  const publishProgress = () => {
    if (!ctx) return;
    const remainingMs = sites.reduce((sum, x) => sum + siteRemainingMs(x, timings[x.id] ?? FAST_SITE_TIMING), 0);
    const found = sites.reduce((sum, x) => sum + x.found, 0);
    const progress: StepProgress = {
      kind: "step",
      done: found,
      total: found,
      failed: 0,
      current: null,
      items: foundItems.slice(0, RUN_ITEMS_MAX),
      etaAt: remainingMs > 0 ? new Date(Date.now() + remainingMs).toISOString() : null,
      sites: sites.map((x) => ({ ...x })),
      updatedAt: new Date().toISOString(),
    };
    ctx.setMetrics({ progress });
  };
  const siteStarted = (id: FirstRunSiteId, quota: number) => {
    const x = site(id);
    if (!x) return;
    x.state = "searching";
    x.detail = "Starting";
    x.pagesLeft = quota;
    publishProgress();
  };
  const siteFinished = (id: FirstRunSiteId, state: "done" | "skipped", reason?: string) => {
    const x = site(id);
    if (!x) return;
    x.state = state;
    x.detail = null;
    x.error = reason ?? null;
    x.searchesLeft = 0;
    x.pagesLeft = 0;
    publishProgress();
  };
  const jobsFound = (id: FirstRunSiteId, jobs: { job_id: string; job_title: string | null; company: string | null }[]) => {
    const x = site(id);
    if (!x || jobs.length === 0) return;
    x.found += jobs.length;
    x.pagesLeft = Math.max(0, x.pagesLeft - jobs.length);
    for (const job of jobs) {
      foundItems.unshift({ id: String(job.job_id), title: job.job_title, company: job.company, state: "done", note: x.label });
    }
    publishProgress();
  };
  const siteHooks = (id: FirstRunSiteId) => ({
    recorder,
    onJob: (job: { job_id: string; job_title: string | null; company: string | null }) => jobsFound(id, [job]),
    onProgress: (e: Parameters<typeof applySiteEvent>[1]) => {
      const x = site(id);
      if (!x) return;
      applySiteEvent(x, e);
      publishProgress();
    },
  });
  const LIMIT_REACHED = "Today's limit for this site is reached";
  publishProgress();

  let totalNewJobsSaved = 0;
  let linkedinFunnelMetrics: LinkedInFunnelMetrics | null = null;
  let linkedinBlocked: LinkedInBlockInfo | null = null;
  let cfFunnelStats: { discovered: number; unseen: number; saved: number } | null = null;

  const needsBaseResume =
    activeSources.includes("linkedin") || activeSources.includes("careers_future");
  const baseResume = needsBaseResume ? await loadBaseResumeForScraper(supabase) : null;
  if (needsBaseResume) {
    if (baseResume) {
      console.log(`[Scraper] Loaded master resume context for Phase 1 Hybrid Triage (${(baseResume.skills || []).length} skills).`);
    } else {
      console.log("[Scraper] No parsed master resume found; running Phase 1 Triage in Query-Anchored + Guardrails mode.");
    }
  }
  // Records what each site decided about every listing (job_sightings), for the run report.
  const recorder = createRunRecorder(settings, activeSources, baseResume);

  // 1. LinkedIn Scraping (Smart Global Funnel)
  if (activeSources.includes("linkedin")) {
    console.log("\n==================== Starting LinkedIn Smart Global Funnel ====================");
    const queries = cli.query ? [cli.query] : settings.linkedinQueries;
    const dailyTarget = Math.min(
      SAFE_MAX_SCRAPE_PER_SOURCE,
      settings.maxJobsPerSearch.daily_scrape_linkedin ?? 15
    );

    if (queries.length === 0) {
      console.log("ℹ️ Your search plan has no search words for LinkedIn. Add some to your plan or pass --query.");
    }

    // How many jobs from this site were already scraped today (UTC)
    const alreadyScrapedToday = await countScrapedToday(supabase, ["linkedin"]);

    const remainingDailyTarget = cli.force
      ? (cli.limit ? Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, cli.limit) : dailyTarget)
      : Math.max(0, dailyTarget - alreadyScrapedToday);

    if (cli.force) {
      console.log(`[LinkedIn] [FORCE BYPASS] Bypassing daily scraped count (${alreadyScrapedToday} already scraped today). Target limit for this run: ${remainingDailyTarget}`);
    } else {
      console.log(`[LinkedIn] Daily cap: ${dailyTarget} jobs | Already scraped today: ${alreadyScrapedToday} | Remaining quota for today: ${remainingDailyTarget}`);
    }

    if (!cli.force && remainingDailyTarget <= 0) {
      console.log(`[LinkedIn] Daily safety limit of ${dailyTarget} jobs already reached today. Halting LinkedIn scraping.`);
      siteFinished("linkedin", "skipped", LIMIT_REACHED);
    } else if (queries.length > 0) {
      siteStarted("linkedin", remainingDailyTarget);
      const funnelResult = await runLinkedInGlobalFunnel({
        queries,
        plan: cli.query ? null : settings.plan,
        lookbacks: settings.linkedinLookbacks,
        location: settings.linkedinConfig.location,
        supabase,
        config: settings.linkedinConfig,
        dailyCap: dailyTarget,
        remainingQuota: remainingDailyTarget,
        baseResume,
        dreamJobProfile: settings.dreamJobProfile,
        useLlmTriage: Boolean(settings.hasLlmApiKey),
        hooks: siteHooks("linkedin"),
      });
      // A block keeps the jobs found before it; with none, the site shows why it stopped.
      // (The funnel already logs a fresh block as a warning; an earlier pause is just noted.)
      linkedinBlocked = funnelResult.blocked ?? null;
      if (linkedinBlocked && funnelResult.jobs.length === 0) {
        siteFinished("linkedin", "skipped", linkedinBlocked.message);
      } else {
        siteFinished("linkedin", "done", linkedinBlocked?.message);
      }

      linkedinFunnelMetrics = funnelResult.metrics;
      if (!cli.dryRun && !cli.query) await markTermsRun(supabase, "linkedin", funnelResult.searchedTerms ?? []);

      if (funnelResult.jobs.length > 0) {
        if (!cli.dryRun) {
          const savedCount = await saveJobsToSupabase(supabase, funnelResult.jobs);
          totalNewJobsSaved += savedCount;
          linkedinFunnelMetrics.jobs_saved = savedCount;
        } else {
          console.log(`[Dry-Run] Extracted ${funnelResult.jobs.length} qualifying LinkedIn jobs:`);
          funnelResult.jobs.forEach((j, idx) => console.log(`  ${idx + 1}. [${j.job_id}] ${j.job_title} @ ${j.company}`));
        }
      } else {
        console.log("[LinkedIn] No new qualifying jobs found across global funnel.");
      }
    }
  } else {
    console.log("\nℹ️ Skipping LinkedIn Scraping (disabled in arguments / settings).");
  }

  // 2. CareersFuture Scraping (Smart Global Funnel)
  if (activeSources.includes("careers_future")) {
    console.log("\n================= Starting CareersFuture Smart Global Funnel =================");
    const queries = cli.query ? [cli.query] : settings.careersFutureQueries;
    const dailyTarget = Math.min(
      SAFE_MAX_SCRAPE_PER_SOURCE,
      settings.maxJobsPerSearch.daily_scrape_careers_future ?? 15
    );

    if (queries.length === 0) {
      console.log("ℹ️ Your search plan has no search words for MyCareersFuture. Add some to your plan or pass --query.");
    }

    // How many jobs from this site were already scraped today (UTC)
    const alreadyScrapedToday = await countScrapedToday(supabase, ["careers_future"]);

    const remainingDailyTarget = cli.force
      ? (cli.limit ? Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, cli.limit) : dailyTarget)
      : Math.max(0, dailyTarget - alreadyScrapedToday);

    if (cli.force) {
      console.log(`[CareersFuture] [FORCE BYPASS] Bypassing daily scraped count (${alreadyScrapedToday} already scraped today). Target limit for this run: ${remainingDailyTarget}`);
    } else {
      console.log(`[CareersFuture] Daily cap: ${dailyTarget} jobs | Already scraped today: ${alreadyScrapedToday} | Remaining quota for today: ${remainingDailyTarget}`);
    }

    if (!cli.force && remainingDailyTarget <= 0) {
      console.log(`[CareersFuture] Daily safety limit of ${dailyTarget} jobs already reached today. Halting CareersFuture scraping.`);
      siteFinished("careers_future", "skipped", LIMIT_REACHED);
    } else if (queries.length > 0) {
      siteStarted("careers_future", remainingDailyTarget);
      const cfResult = await runCareersFutureGlobalFunnel({
        queries,
        plan: cli.query ? null : settings.plan,
        supabase,
        config: settings.careersFutureConfig,
        remainingQuota: remainingDailyTarget,
        baseResume,
        dreamJobProfile: settings.dreamJobProfile,
        strictness: settings.linkedinConfig.relevanceStrictness || "balanced",
        useLlmTriage: Boolean(settings.hasLlmApiKey),
        hooks: siteHooks("careers_future"),
      });
      siteFinished("careers_future", "done");
      if (!cli.dryRun && !cli.query) await markTermsRun(supabase, "careers_future", queries);

      let cfSaved = 0;
      if (cfResult.jobs.length > 0) {
        if (!cli.dryRun) {
          cfSaved = await saveJobsToSupabase(supabase, cfResult.jobs);
          totalNewJobsSaved += cfSaved;
        } else {
          cfSaved = cfResult.jobs.length;
          console.log(`[Dry-Run] Extracted ${cfResult.jobs.length} qualifying CareersFuture jobs:`);
          cfResult.jobs.forEach((j, idx) => console.log(`  ${idx + 1}. [${j.job_id}] ${j.job_title} @ ${j.company}`));
        }
      } else {
        console.log("[CareersFuture] No new qualifying jobs found across global funnel.");
      }

      cfFunnelStats = {
        discovered: cfResult.discoveredRaw,
        unseen: cfResult.uniqueCandidates,
        saved: cfSaved,
      };
    }
  } else {
    console.log("\nℹ️ Skipping CareersFuture Scraping (disabled in arguments / settings).");
  }

  // 3. Direct ATS Target Companies (Greenhouse / Lever / Ashby)
  const targetCompanies = settings.targetAtsCompanies || [];
  if (activeSources.includes("ats")) {
    console.log("\n============= Starting Direct ATS Scraping (Target Companies) =============");
    console.log(`Target Companies: ${targetCompanies.join(", ") || "None configured"}`);
    if (targetCompanies.length > 0) {
      const dailyTarget = Math.min(
        SAFE_MAX_SCRAPE_PER_SOURCE,
        settings.maxJobsPerSearch.daily_scrape_ats ?? 10
      );

      // How many jobs from this site were already scraped today (UTC)
      const alreadyScrapedToday = await countScrapedToday(supabase, ["greenhouse", "lever", "ashby"]);

      const remainingDailyTarget = cli.force
        ? (cli.limit ? Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, cli.limit) : dailyTarget)
        : Math.max(0, dailyTarget - alreadyScrapedToday);

      if (cli.force) {
        console.log(`[Direct ATS] [FORCE BYPASS] Bypassing daily scraped count (${alreadyScrapedToday} already scraped today). Target limit for this run: ${remainingDailyTarget}`);
      } else {
        console.log(`[Direct ATS] Daily cap: ${dailyTarget} jobs | Already scraped today: ${alreadyScrapedToday} | Remaining quota for today: ${remainingDailyTarget}`);
      }

      if (!cli.force && remainingDailyTarget <= 0) {
        console.log(`[Direct ATS] Daily safety limit of ${dailyTarget} jobs already reached today. Halting Direct ATS scraping.`);
        siteFinished("ats", "skipped", LIMIT_REACHED);
      } else {
        siteStarted("ats", remainingDailyTarget);
        const queries = cli.query ? [cli.query] : settings.allTerms;
        const dedupCache = await getExistingJobsCache(supabase);
        const atsJobs = await scrapeTargetCompanies(targetCompanies, queries, remainingDailyTarget, dedupCache, recorder);
        jobsFound("ats", atsJobs);
        siteFinished("ats", "done");
        if (atsJobs.length > 0) {
          if (!cli.dryRun) {
            const savedCount = await saveJobsToSupabase(supabase, atsJobs);
            totalNewJobsSaved += savedCount;
          } else {
            console.log(`[Dry-Run] Extracted ${atsJobs.length} ATS jobs across target companies.`);
            atsJobs.forEach((j, idx) => console.log(`  ${idx + 1}. [${j.job_id}] ${j.job_title} @ ${j.company}`));
          }
        } else {
          console.log("ℹ️ No new jobs found across configured target companies.");
        }
      }
    } else {
      console.log("ℹ️ Direct ATS is active, but no target company slugs are configured. Add slugs in Settings.");
      siteFinished("ats", "skipped", "No companies added");
    }
  } else {
    console.log("\nℹ️ Skipping Direct ATS Scraping (disabled in arguments / settings).");
  }

  // 4. Remote Feeds (RemoteOK)
  if (activeSources.includes("remote_ok")) {
    console.log("\n=================== Starting Remote Feeds (RemoteOK) ===================");
    const dailyTarget = Math.min(
      SAFE_MAX_SCRAPE_PER_SOURCE,
      settings.maxJobsPerSearch.daily_scrape_remote_ok ?? 10
    );

    // How many jobs from this site were already scraped today (UTC)
    const alreadyScrapedToday = await countScrapedToday(supabase, ["remote_ok"]);

    const remainingDailyTarget = cli.force
      ? (cli.limit ? Math.min(SAFE_MAX_SCRAPE_PER_SOURCE, cli.limit) : dailyTarget)
      : Math.max(0, dailyTarget - alreadyScrapedToday);

    if (cli.force) {
      console.log(`[RemoteOK] [FORCE BYPASS] Bypassing daily scraped count (${alreadyScrapedToday} already scraped today). Target limit for this run: ${remainingDailyTarget}`);
    } else {
      console.log(`[RemoteOK] Daily cap: ${dailyTarget} jobs | Already scraped today: ${alreadyScrapedToday} | Remaining quota for today: ${remainingDailyTarget}`);
    }

    if (!cli.force && remainingDailyTarget <= 0) {
      console.log(`[RemoteOK] Daily safety limit of ${dailyTarget} jobs already reached today. Halting RemoteOK scraping.`);
      siteFinished("remote_ok", "skipped", LIMIT_REACHED);
    } else {
      siteStarted("remote_ok", remainingDailyTarget);
      const queries = cli.query ? [cli.query] : settings.allTerms;
      const favoriteTech = settings.dreamJobProfile?.favorite_tech_stack || [];
      const dedupCache = await getExistingJobsCache(supabase);
      const remoteJobs = await fetchRemoteOkJobs(queries, remainingDailyTarget, favoriteTech, dedupCache, recorder);
      jobsFound("remote_ok", remoteJobs);
      siteFinished("remote_ok", "done");
      if (remoteJobs.length > 0) {
        if (!cli.dryRun) {
          const savedCount = await saveJobsToSupabase(supabase, remoteJobs);
          totalNewJobsSaved += savedCount;
        } else {
          console.log(`[Dry-Run] Extracted ${remoteJobs.length} RemoteOK jobs.`);
          remoteJobs.forEach((j, idx) => console.log(`  ${idx + 1}. [${j.job_id}] ${j.job_title} @ ${j.company}`));
        }
      } else {
        console.log("ℹ️ No new jobs found from RemoteOK.");
      }
    }
  } else {
    console.log("\nℹ️ Skipping Remote Feeds (disabled in arguments / settings).");
  }

  // Sites that never started (e.g. no search terms) are finished too.
  for (const x of sites) {
    if (x.state === "queued" || x.state === "searching") {
      siteFinished(x.id, x.state === "queued" ? "skipped" : "done", x.state === "queued" ? "Nothing to search for" : undefined);
    }
  }

  const funnel = await finishRunRecorder(recorder, supabase, ctx?.runId ?? null, Boolean(cli.dryRun));
  // Score a few skipped jobs to see if the filters missed a good match (saved when they did).
  const spotCheck = await spotCheckSkippedJobs({
    supabase,
    recorder,
    dryRun: Boolean(cli.dryRun),
    hasAiKey: Boolean(settings.hasLlmApiKey),
    linkedinBlocked: Boolean(linkedinBlocked),
    linkedinConfig: settings.linkedinConfig,
  });
  totalNewJobsSaved += spotCheck.rescued;

  console.log("\n=================================================================");
  console.log(`Job scraping complete. Total new jobs saved: ${totalNewJobsSaved}`);
  console.log("=================================================================\n");

  if (!cli.dryRun) {
    try {
      const nowIso = new Date().toISOString();
      const { data: currentSettings } = await supabase
        .from("app_settings")
        .select("id")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const targetId = currentSettings?.id || "00000000-0000-0000-0000-000000000001";
      await supabase
        .from("app_settings")
        .update({ last_scraped_at: nowIso, updated_at: nowIso })
        .eq("id", targetId);
      console.log(`[Schedule] Stamped last_scraped_at to ${nowIso}`);
    } catch (stampErr: any) {
      console.warn("[WARN] Could not update last_scraped_at in app_settings:", stampErr?.message || stampErr);
    }
  }

  if (ctx) {
    const metricsPayload: Record<string, any> = {
      jobs_saved: totalNewJobsSaved,
      sources: activeSources,
      dry_run: Boolean(cli.dryRun),
      funnel,
      spot_check: spotCheck,
    };

    if (linkedinFunnelMetrics) {
      metricsPayload.linkedin_discovered = linkedinFunnelMetrics.discovered_raw;
      metricsPayload.linkedin_unseen = linkedinFunnelMetrics.unique_candidates;
      metricsPayload.linkedin_passed = linkedinFunnelMetrics.passed_quality_floor;
      metricsPayload.linkedin_rejected =
        linkedinFunnelMetrics.hard_rejected + linkedinFunnelMetrics.rejected_below_floor;
      metricsPayload.linkedin_strictness = linkedinFunnelMetrics.strictness;
      metricsPayload.linkedin_llm_triage = linkedinFunnelMetrics.llm_triage_used;
    }
    if (linkedinBlocked) {
      metricsPayload.linkedin_blocked = {
        reason: linkedinBlocked.reason,
        until: linkedinBlocked.until,
        paused_before: linkedinBlocked.pausedBefore,
      };
    }

    if (cfFunnelStats) {
      metricsPayload.cf_saved = cfFunnelStats.saved;
    }

    ctx.setMetrics(metricsPayload);

    const funnelNote = linkedinFunnelMetrics
      ? ` LinkedIn funnel: ${linkedinFunnelMetrics.discovered_raw} discovered -> ${linkedinFunnelMetrics.unique_candidates} unseen -> ${linkedinFunnelMetrics.passed_quality_floor} passed (${linkedinFunnelMetrics.strictness}) -> ${linkedinFunnelMetrics.details_fetched} fetched.`
      : "";
    const blockedNote = linkedinBlocked ? ` ${linkedinBlocked.message}` : "";

    ctx.setSummary(
      cli.dryRun
        ? `Dry-run completed across ${activeSources.join(", ")}.${funnelNote}${blockedNote}`
        : `Scraped and saved ${totalNewJobsSaved} new job listing(s) across ${activeSources.join(", ")}.${funnelNote}${blockedNote}`
    );
  }
}

async function main() {
  // Cloud runs stop once the data moved to the user's computer (no run row is written).
  if (await isDataMovedAway(createSupabaseStaticClient())) return;
  if ((await isPausedForPlan(createSupabaseStaticClient())).paused) return;
  await withTelemetry(
    {
      workflowName: "Daily Job Scraper",
      workflowId: "scrape_jobs",
    },
    async (ctx) => {
      await runScraper(ctx);
    }
  );
}

main().catch((err) => {
  console.error("Fatal error in job scraper:", err);
  process.exit(1);
});
