import { redirect } from "next/navigation";

type PageProps = {
  params: Promise<{ job_id: string }>;
  searchParams?: Promise<{ source?: string }>;
};

/**
 * Old cover letter page. The cover letter now opens as a side panel, so this
 * sends old links to the job page with the panel already open.
 */
export default async function JobCoverLetterPage({ params, searchParams }: PageProps) {
  const { job_id } = await params;
  const source = (await searchParams)?.source;
  const query = new URLSearchParams({ coverLetter: "1" });
  if (source) query.set("source", source);
  redirect(`/jobs/${encodeURIComponent(job_id)}?${query.toString()}`);
}
