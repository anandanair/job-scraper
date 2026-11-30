import { notFound } from "next/navigation";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import {
  checkDuplicateApplication,
  countTodayLinkedInEasyApplies,
  getAppSettings,
  getCoverLetterByJobId,
  getJobById,
  getLatestSessionForJob,
  getUserProfileByEmail,
} from "@/lib/supabase/queries";
import { isServerlessCloudRuntime } from "@/lib/auto-apply/worker-manager";
import AutoApplyWorkspaceClient from "@/components/jobs/AutoApplyWorkspaceClient";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ job_id: string }>;
};

export default async function JobAutoApplyPage({ params }: PageProps) {
  const { job_id } = await params;
  if (!job_id) notFound();

  const [job, baseResume, coverLetter, latestSession, settings, linkedInTodayCount] =
    await Promise.all([
      getJobById(job_id),
      getUserProfileByEmail(),
      getCoverLetterByJobId(job_id),
      getLatestSessionForJob(job_id),
      getAppSettings(),
      countTodayLinkedInEasyApplies(),
    ]);

  if (!job) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[calc(100vh-200px)] text-center p-8">
        <AlertTriangle className="w-16 h-16 text-red-500 mb-4" />
        <h1 className="text-2xl font-bold text-gray-800 mb-2">Job Not Found</h1>
        <Link
          href="/jobs/top-matches"
          className="mt-4 inline-flex items-center px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-md hover:bg-indigo-700"
        >
          Back to Top Matches
        </Link>
      </div>
    );
  }

  const duplicateCheck = await checkDuplicateApplication({
    jobId: job.job_id,
    company: job.company,
    jobTitle: job.job_title,
    canonicalApplyUrl: latestSession?.target_apply_url || job.application_url,
  });

  const dailyWarnLimit =
    settings?.application_profile?.linkedin_easy_apply_daily_warn_limit ?? 10;

  return (
    <AutoApplyWorkspaceClient
      initialJob={job}
      baseResume={baseResume}
      initialCoverLetter={coverLetter}
      initialSession={latestSession}
      initialDuplicateCheck={duplicateCheck}
      linkedInTodayCount={linkedInTodayCount}
      dailyWarnLimit={dailyWarnLimit}
      isServerless={isServerlessCloudRuntime()}
    />
  );
}
