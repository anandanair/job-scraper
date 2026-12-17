import { redirect } from "next/navigation";
import { getJobsTabCounts } from "@/lib/supabase/queries";

export const dynamic = "force-dynamic";

/** Opens the list most likely to lead to an application. */
export default async function JobsIndexPage() {
  const counts = await getJobsTabCounts().catch(() => null);
  if (counts?.tailoredCount) redirect("/jobs/tailored");
  if (counts?.matchesCount) redirect("/jobs/top-matches");
  redirect("/jobs/new");
}
