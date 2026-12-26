import { after, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { isDemoRequest } from "@/lib/demo/profile";
import { getPlanState } from "@/lib/plan/store";
import { addAnyway, AddAnywayError } from "@/lib/queue/add-anyway";
import { loadBaseResume, loadScoringSettings, probeScoringColumns, SCORE_JOB_COLUMNS, scoreAndSaveJob, type ScoreableJob } from "@/lib/scoring/score-one";
import { loadScraperSettings } from "@/lib/scraper/supabase-utils";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Scores the job after the answer was sent. If that fails, the next visit does it. */
async function score(jobId: string): Promise<void> {
  try {
    const supabase = createSupabaseStaticClient();
    const [settings, resume, columns, job] = await Promise.all([
      loadScoringSettings(supabase),
      loadBaseResume(supabase),
      probeScoringColumns(supabase),
      supabase.from("jobs").select(SCORE_JOB_COLUMNS).eq("job_id", jobId).is("resume_score", null).maybeSingle(),
    ]);
    if (job.data) await scoreAndSaveJob({ ...settings, ...columns, supabase, resume }, job.data as unknown as ScoreableJob);
  } catch (err) {
    console.warn(`[AddAnyway] ${jobId} is scored in the next visit:`, (err as Error).message);
  }
}

/** POST /api/queue/add { id }: puts a job from the daily report on the list. */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Database is not connected." }, { status: 503 });
  if (await isDemoRequest()) return NextResponse.json({ error: "This isn't available in the demo." }, { status: 409 });
  const { id } = ((await request.json().catch(() => null)) ?? {}) as { id?: unknown };
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Which job?" }, { status: 400 });
  try {
    const supabase = createSupabaseStaticClient();
    const [settings, plan, row] = await Promise.all([
      loadScraperSettings(supabase),
      getPlanState(supabase),
      supabase.from("app_settings").select("schedule_timezone").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const { jobId, needsScore } = await addAnyway(supabase, id, {
      plan: plan.status === "active" ? plan.active : null,
      linkedinConfig: settings.linkedinConfig,
      timezone: (row.data?.schedule_timezone as string | null) ?? null,
    });
    if (needsScore) after(() => score(jobId));
    revalidateTag("dashboard-stats", "default");
    return NextResponse.json({ jobId });
  } catch (err) {
    if (err instanceof AddAnywayError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[AddAnyway] Failed:", err);
    return NextResponse.json({ error: "Couldn't add this job. Try again." }, { status: 500 });
  }
}
