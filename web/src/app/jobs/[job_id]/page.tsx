import Link from "next/link";
import { SearchX, TriangleAlert } from "lucide-react";
import { getJobById } from "@/lib/supabase/queries";
import JobDetailsClient from "@/components/jobs/JobDetailsClient";
import StatusScreen from "@/components/shared/StatusScreen";

type PageProps = {
  params: Promise<{ job_id: string }>;
};

const pill =
  "inline-flex h-9 items-center rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90";

export default async function JobDetailPage({ params }: PageProps) {
  const { job_id } = await params;

  let job;
  try {
    job = await getJobById(job_id);
  } catch (error) {
    console.error(`Error fetching job details for ID ${job_id}:`, error);
    return (
      <StatusScreen
        icon={<TriangleAlert className="size-6" />}
        title="Couldn't load this job"
        body="Something went wrong while loading it. Please try again in a moment."
        actions={
          <Link href={`/jobs/${job_id}`} className={pill}>
            Try again
          </Link>
        }
      />
    );
  }

  if (!job) {
    return (
      <StatusScreen
        icon={<SearchX className="size-6" />}
        title="This job isn't here any more"
        body="It may have been removed, or the link is wrong."
        actions={
          <Link href="/jobs" className={pill}>
            Browse jobs
          </Link>
        }
      />
    );
  }

  return <JobDetailsClient initialJob={job} />;
}
