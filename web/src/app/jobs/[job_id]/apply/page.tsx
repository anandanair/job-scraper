import Link from "next/link";
import { SearchX } from "lucide-react";
import { getHomeSprintData, getJobById } from "@/lib/supabase/queries";
import { isReadyToApply } from "@/lib/daily-sprint";
import StatusScreen from "@/components/shared/StatusScreen";
import ApplyScreen from "@/components/phone/apply/ApplyScreen";

export const dynamic = "force-dynamic";

/** Everything needed to apply for one job, on one screen (made for phones). */
export default async function ApplyPage({ params }: { params: Promise<{ job_id: string }> }) {
  const { job_id } = await params;
  const [job, home] = await Promise.all([getJobById(job_id), getHomeSprintData()]);

  if (!job) {
    return (
      <StatusScreen
        icon={<SearchX className="size-6" />}
        title="This job isn't here any more"
        body="It may have been removed, or the link is wrong."
        actions={
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground"
          >
            Go to Home
          </Link>
        }
      />
    );
  }

  const next = home.sprintJobs.find((j) => j.job_id !== job.job_id && isReadyToApply(j));
  return (
    <ApplyScreen
      key={job.job_id}
      initialJob={job}
      candidateProfile={home.candidateProfile}
      initialVault={home.screeningVault}
      hasApiKey={home.hasApiKey}
      hasBaseResume={home.hasBaseResume}
      nextJob={next ? { id: next.job_id, title: next.job_title ?? "", company: next.company ?? "" } : null}
    />
  );
}
