import {
  getCachedDashboardStats,
  getAppSettings,
  getJobsTabCounts,
  getTopScoredJobs,
  getLastScrapedAt,
  getAppliedTrackerJobs,
} from "@/lib/supabase/queries";
import { countApplications, getUpcomingStep, isActiveStatus } from "@/lib/applied-status";
import { clampDailyApplyGoal, getLocalDateKey, shiftDateKey } from "@/lib/daily-sprint";
import { reduceGameState } from "@/lib/gamification";
import {
  WEEKDAY_NAMES,
  bestWeekday,
  buildHeatmap,
  buildProgressFunnel,
  countAppliedByDay,
  summarizeWeek,
} from "@/lib/analytics";
import { ensureSetupCompleted } from "@/lib/setup/page-guard";
import type { DashboardStats } from "@/types";
import AnalyticsHeader from "@/components/analytics/AnalyticsHeader";
import { plural } from "@/components/analytics/ui";
import StreakCard from "@/components/analytics/StreakCard";
import WeekCard from "@/components/analytics/WeekCard";
import TotalsCard from "@/components/analytics/TotalsCard";
import ActivityHeatmap from "@/components/analytics/ActivityHeatmap";
import OutcomesCard from "@/components/analytics/OutcomesCard";
import BestMatchesCard from "@/components/analytics/BestMatchesCard";
import JobPipelineCard from "@/components/analytics/JobPipelineCard";
import SearchPerformanceCard from "@/components/analytics/SearchPerformanceCard";
import { getPlanState } from "@/lib/plan/store";
import { createSupabaseStaticClient } from "@/utils/supabase/server";
import { getSearchPerformance } from "@/lib/sightings/performance-server";

export const dynamic = "force-dynamic";

const HEATMAP_WEEKS = 52;

const EMPTY_STATS: DashboardStats = {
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

export default async function AnalyticsPage() {
  // Server's local date (same convention as the stats RPC).
  const now = new Date();
  const serverToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;

  // Each call fails soft so the page still renders (with zeros) when one is unavailable.
  const [statsData, appSettings, tabCounts, topMatches, lastScrapedAt, tracker, searchPerf, planState] = await Promise.all([
    getCachedDashboardStats(serverToday).catch(() => null),
    getAppSettings().catch(() => null),
    getJobsTabCounts().catch(() => null),
    getTopScoredJobs(1, 6).catch(() => [] as Awaited<ReturnType<typeof getTopScoredJobs>>),
    getLastScrapedAt().catch(() => null),
    getAppliedTrackerJobs().catch(() => null),
    getSearchPerformance(30),
    getPlanState(createSupabaseStaticClient()).catch(() => null),
  ]);

  await ensureSetupCompleted(appSettings?.setup_completed);

  const stats = statsData ?? EMPTY_STATS;
  const jobs = tracker?.jobs ?? [];
  const nowMs = now.getTime();

  // Habit numbers use the same timezone and rules as Home and the navbar.
  const timezone = appSettings?.schedule_timezone;
  const todayKey = getLocalDateKey(now, timezone);
  const dailyGoal = clampDailyApplyGoal(appSettings?.daily_apply_goal);
  const byDay = countAppliedByDay(jobs, timezone);
  const appliedToday = byDay.get(todayKey) ?? 0;
  const { state: habitState } = reduceGameState({
    rawState: appSettings?.habit_state,
    appliedTodayCount: appliedToday,
    dailyGoal,
    todayKey,
    event: { type: "sync" },
  });

  const lastSevenDays = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDateKey(todayKey, i - 6);
    return { date, count: byDay.get(date) ?? 0 };
  });
  const week = summarizeWeek(byDay, todayKey, dailyGoal);
  const grid = buildHeatmap(byDay, todayKey, HEATMAP_WEEKS, dailyGoal);
  const cells = grid.flat().filter((c) => c.level >= 0);
  const best = bestWeekday(byDay);

  const counts = countApplications(jobs, nowMs);
  const totalApplied = tracker ? counts.active + counts.closed : stats.totalAppliedJobs;
  const upcomingSteps = jobs.filter((j) => isActiveStatus(j.status) && getUpcomingStep(j, nowMs)).length;

  const left = dailyGoal - appliedToday;
  const greeting =
    left <= 0
      ? "You hit today's goal. Nice work."
      : appliedToday > 0
        ? `${left} more ${left === 1 ? "application" : "applications"} to reach today's goal.`
        : habitState.current_streak > 0
          ? `Apply to one job today to keep your ${habitState.current_streak} day streak going.`
          : "Apply to one job today to start a streak.";

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-7xl flex-col px-1 sm:px-3">
      <AnalyticsHeader lastScrapedAt={lastScrapedAt} greeting={greeting} />

      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-4">
        <div className="space-y-4" style={{ animation: "var(--animate-card-enter)" }}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <StreakCard
              habitState={habitState}
              dailyGoal={dailyGoal}
              appliedToday={appliedToday}
              lastSevenDays={lastSevenDays}
            />
            <WeekCard week={week} dailyGoal={dailyGoal} todayKey={todayKey} />
            <div className="min-w-0 md:col-span-2 xl:col-span-1">
              <TotalsCard
                total={totalApplied}
                active={counts.active}
                needsAction={counts.needsAction}
                upcomingSteps={upcomingSteps}
              />
            </div>
          </div>

          <ActivityHeatmap
            grid={grid}
            todayKey={todayKey}
            dailyGoal={dailyGoal}
            stats={[
              { label: "Days you applied", value: String(cells.filter((c) => c.count > 0).length) },
              { label: "Goal met", value: plural(cells.filter((c) => c.level >= 2).length, "day") },
              { label: "Best streak", value: plural(habitState.longest_streak, "day") },
              { label: "Busiest day", value: best === null ? "—" : WEEKDAY_NAMES[best] },
            ]}
          />

          <OutcomesCard byStatus={counts.byStatus} funnel={buildProgressFunnel(jobs)} />

          {searchPerf && <SearchPerformanceCard perf={searchPerf} plan={planState?.status === "active" ? planState.active.plan : null} />}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
            <div className="min-w-0 lg:col-span-3">
              <BestMatchesCard jobs={topMatches} />
            </div>
            <div className="min-w-0 lg:col-span-2">
              <JobPipelineCard
                stats={stats}
                newCount={tabCounts?.newCount ?? stats.totalNewJobs}
                matchesCount={tabCounts?.matchesCount ?? stats.totalTopMatches}
                tailoredCount={tabCounts?.tailoredCount ?? stats.customResumeJobsCount}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
