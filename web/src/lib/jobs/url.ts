/**
 * Pure, client-safe helper that resolves a JobTrack job's external listing/application URL.
 * Returns null when a job (such as a text-only imported posting) has no resolvable URL.
 */
export function resolveJobListingUrl(job: {
  job_id: string;
  provider?: string | null;
  application_url?: string | null;
}): string | null {
  const rawUrl = (job.application_url || "").trim();
  if (/^https?:\/\//i.test(rawUrl)) {
    return rawUrl;
  }

  const jobId = (job.job_id || "").trim();
  if (!jobId || jobId.startsWith("imported_")) {
    return null;
  }

  if (job.provider === "careers_future") {
    return `https://www.mycareersfuture.gov.sg/job/${jobId}`;
  }
  if (job.provider === "remote_ok") {
    return `https://remoteok.com/remote-jobs/${jobId}`;
  }
  if (job.provider === "linkedin" || (!job.provider && /^\d+$/.test(jobId))) {
    return `https://www.linkedin.com/jobs/view/${jobId}`;
  }

  return null;
}
