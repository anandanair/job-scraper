import {
  getCachedDashboardStats,
  getAppSettings,
  getJobsTabCounts,
  getTopScoredJobs,
  getAppliedJobsCountsLastNDays,
  getLastScrapedAt,
} from "@/lib/supabase/queries";
import { ensureSetupCompleted } from "@/lib/setup/page-guard";
import DashboardHero from "@/components/dashboard/DashboardHero";
import KpiCards from "@/components/dashboard/KpiCards";
import PipelineFunnel from "@/components/dashboard/PipelineFunnel";
import TopMatchesPreview from "@/components/dashboard/TopMatchesPreview";
import ActivityChart from "@/components/dashboard/ActivityChart";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  // Server's local date in YYYY-MM-DD format (same convention as the stats RPC)
  const now = new Date();
  const localToday = `${now.getFullYear()}-${(now.getMonth() + 1)
    .toString()
    .padStart(2, "0")}-${now.getDate().toString().padStart(2, "0")}`;

  // Fetch all dashboard data in parallel; each call fails soft so the page
  // still renders (with zeros) when a dependency is unavailable.
  const [statsData, appSettings, tabCounts, topMatches, activity, lastScrapedAt] =
    await Promise.all([
      getCachedDashboardStats(localToday).catch(() => null),
      getAppSettings().catch(() => null),
      getJobsTabCounts().catch(() => null),
      getTopScoredJobs(1, 5).catch(() => [] as Awaited<ReturnType<typeof getTopScoredJobs>>),
      getAppliedJobsCountsLastNDays(14).catch(
        () => [] as { date: string; count: number }[],
      ),
      getLastScrapedAt().catch(() => null),
    ]);

  await ensureSetupCompleted(appSettings?.setup_completed);

  const stats = statsData ?? {
    totalNewJobs: 0,
    totalAppliedJobs: 0,
    totalTopMatches: 0,
    expiredJobsCount: 0,
    pendingScoreJobsCount: 0,
    scoredJobsCount: 0,
    customResumeJobsCount: 0,
    noCustomResumeJobsCount: 0,
    scoredWithOriginalResumeCount: 0,
    scoredWithCustomResumeCount: 0,
    linkedInJobsCount: 0,
    careersFutureJobsCount: 0,
    remoteOkJobsCount: 0,
    atsJobsCount: 0,
    appliedTodayCount: 0,
  };

  // KPI numbers mirror the jobs page tab pills so both views always agree
  const newCount = tabCounts?.newCount ?? stats.totalNewJobs;
  const matchesCount = tabCounts?.matchesCount ?? stats.totalTopMatches;
  const tailoredCount = tabCounts?.tailoredCount ?? stats.customResumeJobsCount;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <DashboardHero lastScrapedAt={lastScrapedAt} />

      <KpiCards
        newCount={newCount}
        matchesCount={matchesCount}
        tailoredCount={tailoredCount}
        appliedCount={stats.totalAppliedJobs}
      />

      <PipelineFunnel stats={stats} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <TopMatchesPreview jobs={topMatches} />
        </div>
        <div className="lg:col-span-2">
          <ActivityChart data={activity} />
        </div>
      </div>
    </div>
  );
}
