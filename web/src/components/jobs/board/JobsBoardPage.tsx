import { Suspense } from "react";
import { getJobById, getJobsTabCounts } from "@/lib/supabase/queries";
import { isMaybe } from "@/lib/jobs/maybe";
import { ACTIVE_UNAPPLIED_STATUSES } from "@/lib/jobs/statuses";
import { fetchJobList, parseJobListFilters, type JobListTab } from "@/lib/jobs-list";
import JobsBoard from "./JobsBoard";

type SearchParams = Promise<Record<string, string | string[] | undefined>> | undefined;

/** Server part of the Jobs page: first batch of the list plus the tab counts. */
export default async function JobsBoardPage({ tab, searchParams }: { tab: JobListTab; searchParams: SearchParams }) {
  const params = (await searchParams) ?? {};
  const filters = parseJobListFilters(params);
  const [{ jobs: firstBatch, total }, tabCounts] = await Promise.all([fetchJobList(tab, 0, filters), getJobsTabCounts()]);

  // A link to a specific job (?selectedJobId=) shows it even when it's further down the list.
  let jobs = firstBatch;
  const wanted = typeof params.selectedJobId === "string" ? params.selectedJobId : undefined;
  if (wanted && !jobs.some((j) => j.job_id === wanted)) {
    const job = await getJobById(wanted).catch(() => null);
    const here = job && job.is_active && isMaybe(job) === (tab === "maybe");
    if (here && ACTIVE_UNAPPLIED_STATUSES.includes(job.status)) jobs = [job, ...jobs];
  }

  return (
    <Suspense fallback={null}>
      <JobsBoard tab={tab} initialJobs={jobs} total={total} tabCounts={tabCounts} sort={filters.sort} />
    </Suspense>
  );
}
