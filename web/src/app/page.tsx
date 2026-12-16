import Link from "next/link";
import { Sparkles, ArrowRight, RefreshCw } from "lucide-react";
import {
  getAppSettings,
  getHomeSprintData,
} from "@/lib/supabase/queries";
import { ensureSetupCompleted } from "@/lib/setup/page-guard";
import { DailyApplyHub } from "@/components/home/DailyApplyHub";

export const dynamic = "force-dynamic";

function computeHomeRenderMeta(lastScrapedAt: string | null): {
  nowIso: string;
  isScrapeStale: boolean;
} {
  const now = new Date();
  const isScrapeStale = !lastScrapedAt
    ? true
    : (now.getTime() - new Date(lastScrapedAt).getTime()) / (1000 * 60 * 60) >= 24;
  return {
    nowIso: now.toISOString(),
    isScrapeStale,
  };
}

export default async function Home() {
  const [appSettings, sprintData] = await Promise.all([
    getAppSettings().catch(() => null),
    getHomeSprintData().catch(() => null),
  ]);

  await ensureSetupCompleted(appSettings?.setup_completed);

  const hasApiKey = sprintData?.hasApiKey ?? Boolean(appSettings?.llm_api_key);
  const { nowIso, isScrapeStale } = computeHomeRenderMeta(
    sprintData?.lastScrapedAt ?? null,
  );

  return (
    <div className="w-full lg:h-full lg:flex lg:flex-col lg:min-h-0 lg:overflow-hidden">
      {!hasApiKey && (
        <div className="mb-3 shrink-0 flex flex-col items-start justify-between gap-4 rounded-2xl border border-primary-border bg-primary-soft p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4">
            <div className="shrink-0 rounded-xl bg-primary/12 p-3 text-primary">
              <Sparkles className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-primary-soft-foreground">
                Welcome to JobTrack! Get started in 2 minutes
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-primary-soft-foreground">
                Connect your AI API key and configure your job search
                preferences in Settings to enable automated job scoring,
                resume personalization, and scraping.
              </p>
            </div>
          </div>
          <Link
            href="/settings"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-all hover:bg-primary/90"
          >
            Configure Settings
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}

      {isScrapeStale && (
        <div className="mb-3 shrink-0 flex items-center justify-between gap-3 rounded-xl border border-warning-border/80 bg-warning-soft px-4 py-2 text-xs text-warning-soft-foreground">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-3.5 w-3.5 text-warning shrink-0" />
            <span>
              {sprintData?.lastScrapedAt
                ? "Your job feed hasn't been updated in over 24 hours."
                : "No scrapes recorded yet."}
            </span>
          </div>
          <Link
            href="/settings?tab=cloud"
            className="font-semibold underline hover:no-underline shrink-0"
          >
            Run Scraper
          </Link>
        </div>
      )}

      {sprintData && (
        <DailyApplyHub
          initialSprintJobs={sprintData.sprintJobs}
          initialTriageJobs={sprintData.triageJobs}
          initialDailyApplyGoal={sprintData.dailyApplyGoal}
          initialAppliedTodayCount={sprintData.appliedTodayCount}
          initialAppliedTodayJobs={sprintData.appliedTodayJobs}
          initialHabitState={sprintData.habitState}
          initialScreeningVault={sprintData.screeningVault}
          candidateProfile={sprintData.candidateProfile}
          hasApiKey={hasApiKey}
          dueFollowUpsCount={sprintData.dueFollowUpsCount}
          upcomingInterviewsCount={sprintData.upcomingInterviewsCount}
          initialNowIso={nowIso}
        />
      )}
    </div>
  );
}
