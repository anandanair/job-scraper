"use client";

import type { Job } from "@/types";
import JobDetailView from "./details/JobDetailView";

/** Full job details page (/jobs/[job_id]). */
export default function JobDetailsClient({ initialJob }: { initialJob: Job }) {
  return <JobDetailView initialJob={initialJob} variant="page" />;
}
