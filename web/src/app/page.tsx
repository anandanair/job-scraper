import Link from "next/link";
import { Sparkles, ArrowRight, RefreshCw } from "lucide-react";
import {
  getAppSettings,
  getAppliedTrackerJobs,
  getHomeSprintData,
} from "@/lib/supabase/queries";
import { ensureSetupCompleted } from "@/lib/setup/page-guard";
import { isDemoRequest } from "@/lib/demo/profile";
import type { Job } from "@/types";
import { needsAction } from "@/lib/applied-status";
import { isReadyToApply } from "@/lib/daily-sprint";
import { describeJourney } from "@/components/jobs/tracker/journey-text";
import FindJobsButton from "@/components/phone/FindJobsButton";
import TodayList from "@/components/phone/home/TodayList";
import { DailyApplyHub } from "@/components/home/DailyApplyHub";
import StatusLine from "@/components/queue/StatusLine";
import SorterOffer from "@/components/home/SorterOffer";
import { shouldOfferGoogle } from "@/lib/sorter/choice";
import { FirstRunBanner, HideDuringFirstRun, ResumeReviewCard } from "@/components/home/SetupFollowUp";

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

const toTodayJob = (job: Job) => ({ id: job.job_id, title: job.job_title ?? "", company: job.company ?? "" });

export default async function Home() {
  const [appSettings, sprintData, isDemo, tracker] = await Promise.all([
    getAppSettings().catch(() => null),
    getHomeSprintData().catch(() => null),
    isDemoRequest(),
    getAppliedTrackerJobs().catch(() => null),
  ]);

  await ensureSetupCompleted(appSettings?.setup_completed);

  const hasApiKey = sprintData?.hasApiKey ?? Boolean(appSettings?.llm_api_key);
  // The demo can't change the real setup, so don't nudge towards it there.
  const showSetupNudge = !hasApiKey && !isDemo;
  const { nowIso, isScrapeStale } = computeHomeRenderMeta(
    sprintData?.lastScrapedAt ?? null,
  );

  const nowMs = Date.parse(nowIso);

  return (
    <div className="w-full lg:h-full lg:flex lg:flex-col lg:min-h-0 lg:overflow-hidden">
      {showSetupNudge && (
        <div className="mb-3 flex shrink-0 flex-col items-start justify-between gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3 shadow-xs sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Sparkles className="size-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-foreground">Finish setting up in 2 minutes</h2>
              <p className="text-xs text-muted-foreground">
                Add your AI key to get job scores, tailored resumes and new jobs.
              </p>
            </div>
          </div>
          <Link
            href="/settings?tab=ai"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Open Settings
            <ArrowRight className="size-3.5" />
          </Link>
        </div>
      )}

      {appSettings && hasApiKey && !isDemo && shouldOfferGoogle(appSettings) && <SorterOffer />}
      <FirstRunBanner />
      <ResumeReviewCard />

      <HideDuringFirstRun>
        <StatusLine className="mb-3 shrink-0 px-1.5 md:mb-2" />
      </HideDuringFirstRun>

      {isScrapeStale && (
        <HideDuringFirstRun>
          <div className="mb-3 flex shrink-0 items-center justify-between gap-3 rounded-full border border-warning-border/70 bg-warning-soft/60 py-1.5 pl-4 pr-1.5 text-xs text-warning-soft-foreground max-md:hidden">
            <span className="flex items-center gap-2">
              <RefreshCw className="size-3.5 shrink-0 text-warning" />
              {sprintData?.lastScrapedAt
                ? "Your job list hasn't been updated in over a day."
                : "No job search has run yet."}
            </span>
            <FindJobsButton quiet size="sm" />
          </div>
          <div className="mx-1.5 mb-3 flex flex-col gap-3 rounded-2xl border border-warning-border/70 bg-warning-soft/60 p-4 md:hidden">
            <p className="text-sm text-warning-soft-foreground">
              {sprintData?.lastScrapedAt
                ? "Your job list hasn't been updated in over a day."
                : "No job search has run yet."}
            </p>
            <FindJobsButton />
          </div>
        </HideDuringFirstRun>
      )}

      {sprintData && (
        <TodayList
          goal={sprintData.dailyApplyGoal}
          appliedToday={sprintData.appliedTodayCount}
          streak={sprintData.habitState.current_streak}
          toSort={sprintData.triageJobs.length}
          offerSearch={!isScrapeStale}
          ready={sprintData.sprintJobs.filter(isReadyToApply).map((job) => ({
            ...toTodayJob(job),
            note: job.customized_resume_id ? "Resume ready" : null,
          }))}
          followUps={(tracker?.jobs ?? [])
            .filter((job) => needsAction(job, nowMs))
            .map((job) => ({ ...toTodayJob(job), note: describeJourney(job, nowMs) }))}
        />
      )}

      {sprintData && (
        <div className="max-md:hidden md:contents">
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
            upcomingInterviewsCount={sprintData.upcomingInterviewsCount}
            initialNowIso={nowIso}
          />
        </div>
      )}
    </div>
  );
}
