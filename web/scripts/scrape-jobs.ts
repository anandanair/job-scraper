import fs from "fs";
import path from "path";
import dotenv from "dotenv";

// 1. Load env files across monorepo locations
const webEnv = path.resolve(process.cwd(), ".env.local");
const rootEnv = path.resolve(process.cwd(), "..", ".env");

if (fs.existsSync(webEnv)) dotenv.config({ path: webEnv });
if (fs.existsSync(rootEnv)) dotenv.config({ path: rootEnv });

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
  SAFE_MAX_SCRAPE_PER_SOURCE,
  LinkedInFunnelMetrics,
} from "../src/lib/scraper";
import { withTelemetry } from "../src/lib/telemetry";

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
  console.log("       JobTrack Autonomous Job Scraper (TypeScript Engine)       ");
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

  let totalNewJobsSaved = 0;
  let linkedinFunnelMetrics: LinkedInFunnelMetrics | null = null;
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

  // 1. LinkedIn Scraping (Smart Global Funnel)
  if (activeSources.includes("linkedin")) {
    console.log("\n==================== Starting LinkedIn Smart Global Funnel ====================");
    const queries = cli.query ? [cli.query] : settings.linkedinQueries;
    const dailyTarget = Math.min(
      SAFE_MAX_SCRAPE_PER_SOURCE,
      settings.maxJobsPerSearch.daily_scrape_linkedin ?? 15
    );

    if (queries.length === 0) {
      console.log("ℹ️ No LinkedIn search queries configured. Set queries in Settings or pass --query.");
    }

    // Check how many jobs for this provider have already been scraped today
    let alreadyScrapedToday = 0;
    try {
      const todayStart = new Date();
      todayStart.setUTCHours(0, 0, 0, 0);
      const { count, error } = await supabase
        .from("jobs")
        .select("job_id", { count: "exact", head: true })
        .eq("provider", "linkedin")
        .gte("scraped_at", todayStart.toISOString());
      if (!error && typeof count === "number") {
        alreadyScrapedToday = count;
      }
    } catch {
      // Non-fatal fallback
    }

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
    } else if (queries.length > 0) {
      const funnelResult = await runLinkedInGlobalFunnel({
        queries,
        location: settings.linkedinConfig.location,
        supabase,
        config: settings.linkedinConfig,
        dailyCap: dailyTarget,
        remainingQuota: remainingDailyTarget,
        baseResume,
        dreamJobProfile: settings.dreamJobProfile,
        useLlmTriage: Boolean(settings.hasLlmApiKey),
      });

      linkedinFunnelMetrics = funnelResult.metrics;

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
      console.log("ℹ️ No CareersFuture search queries configured. Set queries in Settings or pass --query.");
    }

    // Check how many jobs for this provider have already been scraped today
    let alreadyScrapedToday = 0;
    try {
      const todayStart = new Date();
      todayStart.setUTCHours(0, 0, 0, 0);
      const { count, error } = await supabase
        .from("jobs")
        .select("job_id", { count: "exact", head: true })
        .eq("provider", "careers_future")
        .gte("scraped_at", todayStart.toISOString());
      if (!error && typeof count === "number") {
        alreadyScrapedToday = count;
      }
    } catch {
      // Non-fatal fallback
    }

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
    } else if (queries.length > 0) {
      const cfResult = await runCareersFutureGlobalFunnel({
        queries,
        supabase,
        config: settings.careersFutureConfig,
        remainingQuota: remainingDailyTarget,
        baseResume,
        dreamJobProfile: settings.dreamJobProfile,
        strictness: settings.linkedinConfig.relevanceStrictness || "balanced",
        useLlmTriage: Boolean(settings.hasLlmApiKey),
      });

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

      // Check how many ATS jobs have already been scraped today
      let alreadyScrapedToday = 0;
      try {
        const todayStart = new Date();
        todayStart.setUTCHours(0, 0, 0, 0);
        const { count, error } = await supabase
          .from("jobs")
          .select("job_id", { count: "exact", head: true })
          .in("provider", ["greenhouse", "lever", "ashby"])
          .gte("scraped_at", todayStart.toISOString());
        if (!error && typeof count === "number") {
          alreadyScrapedToday = count;
        }
      } catch {
        // Non-fatal fallback
      }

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
      } else {
        const queries = cli.query ? [cli.query] : settings.linkedinQueries;
        const dedupCache = await getExistingJobsCache(supabase);
        const atsJobs = await scrapeTargetCompanies(targetCompanies, queries, remainingDailyTarget, dedupCache);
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

    // Check how many jobs for this provider have already been scraped today
    let alreadyScrapedToday = 0;
    try {
      const todayStart = new Date();
      todayStart.setUTCHours(0, 0, 0, 0);
      const { count, error } = await supabase
        .from("jobs")
        .select("job_id", { count: "exact", head: true })
        .eq("provider", "remote_ok")
        .gte("scraped_at", todayStart.toISOString());
      if (!error && typeof count === "number") {
        alreadyScrapedToday = count;
      }
    } catch {
      // Non-fatal fallback
    }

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
    } else {
      const queries = cli.query ? [cli.query] : settings.linkedinQueries;
      const favoriteTech = settings.dreamJobProfile?.favorite_tech_stack || [];
      const dedupCache = await getExistingJobsCache(supabase);
      const remoteJobs = await fetchRemoteOkJobs(queries, remainingDailyTarget, favoriteTech, dedupCache);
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

    if (cfFunnelStats) {
      metricsPayload.cf_saved = cfFunnelStats.saved;
    }

    ctx.setMetrics(metricsPayload);

    const funnelNote = linkedinFunnelMetrics
      ? ` LinkedIn funnel: ${linkedinFunnelMetrics.discovered_raw} discovered -> ${linkedinFunnelMetrics.unique_candidates} unseen -> ${linkedinFunnelMetrics.passed_quality_floor} passed (${linkedinFunnelMetrics.strictness}) -> ${linkedinFunnelMetrics.details_fetched} fetched.`
      : "";

    ctx.setSummary(
      cli.dryRun
        ? `Dry-run completed across ${activeSources.join(", ")}.${funnelNote}`
        : `Scraped and saved ${totalNewJobsSaved} new job listing(s) across ${activeSources.join(", ")}.${funnelNote}`
    );
  }
}

async function main() {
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
