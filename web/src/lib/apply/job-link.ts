import type { Job } from "@/types";

/** Where to apply for a job: its own form when we know it, else its page on the site it was found on. */
export function jobFormUrl(job: Pick<Job, "job_id" | "provider" | "application_url">): string {
  if (job.application_url?.startsWith("http")) return job.application_url;
  if (job.provider === "careers_future") return `https://www.mycareersfuture.gov.sg/job/${job.job_id}`;
  if (job.provider === "remote_ok") return `https://remoteok.com/remote-jobs/${job.job_id}`;
  return `https://www.linkedin.com/jobs/view/${job.job_id}`;
}
