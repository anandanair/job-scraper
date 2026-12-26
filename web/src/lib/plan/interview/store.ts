import type { SupabaseClient } from "@supabase/supabase-js";
import { sanitizeBasics, sanitizeRecap, sanitizeTurns } from "./engine";
import type { Interview, InterviewKind, InterviewTurn, NextStep, PlanBasics } from "./types";

const COLUMNS = "id, kind, revision, basics, turns, recap, next_step";

interface InterviewRow {
  id: string;
  kind: InterviewKind;
  revision: number;
  basics: unknown;
  turns: unknown;
  recap: unknown;
  next_step: NextStep;
}

const toInterview = (row: InterviewRow): Interview => ({
  id: row.id,
  kind: row.kind,
  revision: row.revision,
  basics: sanitizeBasics(row.basics),
  turns: sanitizeTurns(row.turns),
  recap: sanitizeRecap(row.recap),
  nextStep: row.next_step,
});

/** The database's own error is kept, so a missing table can be told apart. */
const fail = (what: string, error: { message: string; code?: string }) => Object.assign(new Error(`${what}: ${error.message}`), { code: error.code });

export async function getOpenInterview(supabase: SupabaseClient): Promise<Interview | null> {
  const { data, error } = await supabase.from("plan_interviews").select(COLUMNS).eq("status", "open").maybeSingle();
  if (error) throw fail("Could not read the interview", error);
  return data ? toInterview(data as unknown as InterviewRow) : null;
}

/** Ends the open interview, if there is one (of this kind). */
export async function closeInterview(supabase: SupabaseClient, status: "done" | "dropped", kind?: InterviewKind): Promise<void> {
  let query = supabase.from("plan_interviews").update({ status, updated_at: new Date().toISOString() }).eq("status", "open");
  if (kind) query = query.eq("kind", kind);
  const { error } = await query;
  if (error) throw fail("Could not close the interview", error);
}

/** Starts an interview. One that was still open is dropped. */
export async function createInterview(
  supabase: SupabaseClient,
  start: { kind: InterviewKind; basics: PlanBasics; turns?: InterviewTurn[] }
): Promise<Interview> {
  await closeInterview(supabase, "dropped");
  const { data, error } = await supabase
    .from("plan_interviews")
    .insert({ kind: start.kind, basics: start.basics, turns: start.turns ?? [] })
    .select(COLUMNS)
    .single();
  if (error) throw fail("Could not start the interview", error);
  return toInterview(data as unknown as InterviewRow);
}

/** Saves changes to the interview as it was read. Null when it changed or ended in the meantime. */
export async function updateInterview(
  supabase: SupabaseClient,
  interview: Interview,
  changes: Partial<Pick<Interview, "basics" | "turns" | "recap" | "nextStep">>
): Promise<Interview | null> {
  const { nextStep, ...rest } = changes;
  const { data, error } = await supabase
    .from("plan_interviews")
    .update({
      ...rest,
      ...(nextStep ? { next_step: nextStep } : {}),
      revision: interview.revision + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", interview.id)
    .eq("status", "open")
    .eq("revision", interview.revision)
    .select(COLUMNS);
  if (error) throw fail("Could not save your answer", error);
  const row = data?.[0];
  return row ? toInterview(row as unknown as InterviewRow) : null;
}
