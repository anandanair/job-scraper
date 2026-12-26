import { randomUUID } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActivePlan } from "@/lib/plan/store";
import { scoreFromAnswers, type JobScore } from "@/lib/scoring/from-answers";
import { withLinkedInPause } from "@/lib/scraper/linkedin-pause";
import type { LinkedInRunGuard } from "@/lib/scraper/linkedin-transport";
import { jobRow } from "@/lib/scraper/supabase-utils";
import type { LinkedInConfig, ScrapedJob } from "@/lib/scraper/types";
import type { Sorter } from "@/lib/sorter";
import { linkedInLimitFor, localDay, noteLinkedInPushBack } from "./linkedin-limit";
import { readPost } from "./read";
import { finishJob, releaseJob, savePost } from "./store";
import { scoreColumns } from "./to-jobs";
import type { ClaimedJob, QueueRow } from "./types";

/** "Add anyway" in the daily report: the user wants this job on the list, whatever we think of it. */

export class AddAnywayError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export interface AddAnywayContext {
  plan: ActivePlan | null;
  linkedinConfig: LinkedInConfig;
  timezone: string | null;
  now?: Date;
}

export interface AddAnywayResult {
  jobId: string;
  /** The caller can score it, because there were no answers to work with. */
  needsScore: boolean;
}

async function putOnList(supabase: SupabaseClient, listingId: string, now: Date): Promise<boolean> {
  const { data, error } = await supabase.from("jobs").select("job_id, job_state, is_active, is_interested").eq("job_id", listingId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return false;
  if (data.job_state === "new" && data.is_active && data.is_interested !== false) return true;
  const saved = await supabase
    .from("jobs")
    .update({
      job_state: "new",
      is_active: true,
      moved_to_list_at: now.toISOString(),
      maybe_since: null,
      ...(data.is_interested === false ? { is_interested: null, pass_reason: null } : {}),
    })
    .eq("job_id", listingId);
  if (saved.error) throw new Error(saved.error.message);
  return true;
}

/** The score from the saved answers, when they were about the plan as it is now. */
function savedScore({ answers, plan_version, sorter }: QueueRow, post: ScrapedJob, active: ActivePlan | null): JobScore | null {
  if (!answers || !active || plan_version !== active.version) return null;
  try {
    return scoreFromAnswers(active.plan, answers, post, { sorter: sorter as Sorter["id"], planVersion: active.version });
  } catch {
    return null; // an answer is missing
  }
}

/** Takes the job for this request, whatever its result was. Null when someone else is reading it. */
async function claimForUser(supabase: SupabaseClient, row: QueueRow, now: Date): Promise<ClaimedJob | null> {
  const at = now.toISOString();
  const { data, error } = await supabase
    .from("job_queue")
    .update({ status: "reading", claim_id: randomUUID(), claimed_at: at, read_at: at })
    .eq("id", row.id)
    .eq("status", row.status)
    .neq("status", "reading")
    .select("*");
  if (error) throw new Error(error.message);
  return ((data ?? [])[0] as ClaimedJob | undefined) ?? null;
}

/** Opens the page. It counts toward the site's day, like any other. */
async function openPage(supabase: SupabaseClient, row: QueueRow, { linkedinConfig, timezone, now = new Date() }: AddAnywayContext): Promise<ScrapedJob> {
  const job = await claimForUser(supabase, row, now);
  if (!job) throw new AddAnywayError("This job is being opened already. Try again in a minute.", 409);
  /** Nothing was sent to the site, so this doesn't count as an opened page. */
  let untouched = false;
  const putBack = async () => {
    const times = untouched ? { claimed_at: row.claimed_at, read_at: row.read_at } : {};
    const { error } = await supabase.from("job_queue").update({ status: row.status, claim_id: null, ...times }).eq("id", job.id).eq("claim_id", job.claim_id);
    if (error) console.warn("[AddAnyway] Couldn't put the job back:", error.message);
  };
  try {
    // One page the user asked for, so a short pause is enough.
    const config = { ...linkedinConfig, detailFetchMinDelay: 2, detailFetchMaxDelay: 4 };
    const read = (guard?: LinkedInRunGuard) => readPost(job, { linkedinConfig: config, guard });
    let result: Awaited<ReturnType<typeof read>> | null;
    if (job.source === "linkedin") {
      await linkedInLimitFor(supabase, localDay(timezone, now)); // starts the day, so that a push back counts for today
      let slowed = false;
      // The user is waiting, so there is no second try after "slow down".
      const { value, blocked } = await withLinkedInPause(
        supabase,
        undefined,
        async (guard) => {
          const answer = await read(guard);
          slowed = guard.stopped !== null;
          return answer;
        },
        0
      );
      if (slowed) await noteLinkedInPushBack(supabase);
      untouched = blocked?.pausedBefore ?? false;
      if (blocked) throw new AddAnywayError(blocked.message, 503);
      result = value;
    } else result = await read();

    if (result?.kind === "gone") {
      await finishJob(supabase, job, { status: "closed" });
      throw new AddAnywayError("This job is closed, so there is nothing to apply to.", 410);
    }
    if (result?.kind !== "read") throw new AddAnywayError("This job's page couldn't be read. Try again later, or open the post yourself.", 502);
    await savePost(supabase, job, result.post);
    // The next visit compares it with the plan like any other job, so the report stays complete.
    await releaseJob(supabase, job);
    return result.post;
  } catch (err) {
    if (!(err instanceof AddAnywayError) || err.status !== 410) await putBack();
    throw err;
  }
}

export async function addAnyway(supabase: SupabaseClient, id: string, context: AddAnywayContext): Promise<AddAnywayResult> {
  const now = context.now ?? new Date();
  const { data, error } = await supabase.from("job_queue").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new AddAnywayError("This job is no longer on record.", 404);
  const row = data as QueueRow;
  if (await putOnList(supabase, row.listing_id, now)) return { jobId: row.listing_id, needsScore: false };

  const text = row.post ?? (await openPage(supabase, row, context));
  const post: ScrapedJob = { ...text, job_id: row.listing_id, job_title: text.job_title || row.title, company: text.company ?? row.company };
  const score = savedScore(row, post, context.plan);
  const saved = await supabase
    .from("jobs")
    .upsert(
      { ...jobRow(post, now), ...(score ? scoreColumns(score, now) : {}), job_state: "new", moved_to_list_at: now.toISOString() },
      { onConflict: "job_id", ignoreDuplicates: true }
    );
  if (saved.error) throw new Error(saved.error.message);
  return { jobId: row.listing_id, needsScore: !score };
}
