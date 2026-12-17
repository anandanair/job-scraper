import { getAppliedTrackerJobs } from "@/lib/supabase/queries";
import ApplicationTracker from "@/components/jobs/tracker/ApplicationTracker";

export const dynamic = "force-dynamic";

export default async function AppliedJobsPage() {
  const { jobs, needsDbUpdate } = await getAppliedTrackerJobs();
  return <ApplicationTracker initialJobs={jobs} needsDbUpdate={needsDbUpdate} />;
}
