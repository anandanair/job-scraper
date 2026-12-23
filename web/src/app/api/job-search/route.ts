import { NextResponse } from "next/server";
import { demoGuard } from "@/lib/demo/guard";
import { getJobSearch, startJobSearch, stopJobSearch } from "@/lib/system/job-search";
import { WorkflowError } from "@/lib/system/workflow-runner";

export const dynamic = "force-dynamic";

/** The job search running now: { search: { startedAt } | null }. */
export async function GET() {
  return NextResponse.json({ search: getJobSearch() });
}

/** Finds new jobs and scores them, within today's limits. Takes no options; allowed for paired phones. */
export async function POST() {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    return NextResponse.json({ search: await startJobSearch() });
  } catch (err) {
    if (err instanceof WorkflowError && err.status !== 500) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Could not start a job search:", err);
    return NextResponse.json({ error: "Couldn't start the search. Try again." }, { status: 500 });
  }
}

/** Stops the search started with POST. */
export async function DELETE() {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    const stopped = await stopJobSearch();
    if (!stopped) return NextResponse.json({ error: "No job search is running." }, { status: 404 });
    return NextResponse.json({ search: null });
  } catch (err) {
    console.error("Could not stop the job search:", err);
    return NextResponse.json({ error: "Couldn't stop the search. Try again." }, { status: 500 });
  }
}
