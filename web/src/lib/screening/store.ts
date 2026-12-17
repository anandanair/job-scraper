import type { AnswerLibraryEntry, JobScreeningQuestion } from "@/types";
import { createSupabaseServerClient } from "@/utils/supabase/server";

/**
 * Server-side data access for Apply Kit question cards (job_screening_questions)
 * and the reusable answer library (answer_library).
 */

export const MAX_QUESTIONS_PER_JOB = 30;

export interface QuestionPatch {
  question?: string;
  notes?: string | null;
  answer?: string | null;
  max_length?: number | null;
  position?: number;
  library_id?: string | null;
}

export interface LibraryPatch {
  question?: string;
  notes?: string | null;
  answer?: string;
}

const text = (v: unknown, max: number): string | null =>
  typeof v === "string" ? v.slice(0, max) : null;

/** Picks and clamps the editable fields of a question card from an untrusted body. */
export function sanitizeQuestionPatch(body: unknown): QuestionPatch {
  if (!body || typeof body !== "object") return {};
  const b = body as Record<string, unknown>;
  const patch: QuestionPatch = {};
  if (typeof b.question === "string") patch.question = b.question.slice(0, 1500);
  if ("notes" in b) patch.notes = text(b.notes, 3000);
  if ("answer" in b) patch.answer = text(b.answer, 6000);
  if ("max_length" in b) {
    const n = Number(b.max_length);
    patch.max_length = Number.isFinite(n) && n >= 20 ? Math.min(20000, Math.round(n)) : null;
  }
  if (typeof b.position === "number" && Number.isFinite(b.position)) {
    patch.position = Math.max(0, Math.round(b.position));
  }
  return patch;
}

/** Picks and clamps the editable fields of a library entry from an untrusted body. */
export function sanitizeLibraryPatch(body: unknown): LibraryPatch {
  if (!body || typeof body !== "object") return {};
  const b = body as Record<string, unknown>;
  const patch: LibraryPatch = {};
  if (typeof b.question === "string") patch.question = b.question.trim().slice(0, 1500);
  if ("notes" in b) patch.notes = text(b.notes, 3000);
  if (typeof b.answer === "string") patch.answer = b.answer.slice(0, 6000);
  return patch;
}

function fail(context: string, error: { message: string }): never {
  console.error(`${context}:`, error);
  throw new Error(error.message);
}

// --- Question cards ---------------------------------------------------------

export async function listJobQuestions(jobId: string): Promise<JobScreeningQuestion[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("job_screening_questions")
    .select("*")
    .eq("job_id", jobId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) fail("Error loading screening questions", error);
  return (data || []) as JobScreeningQuestion[];
}

export async function createJobQuestion(
  jobId: string,
  patch: QuestionPatch,
): Promise<JobScreeningQuestion> {
  const supabase = await createSupabaseServerClient();
  const existing = await listJobQuestions(jobId);
  if (existing.length >= MAX_QUESTIONS_PER_JOB) {
    throw new Error(`A job can hold up to ${MAX_QUESTIONS_PER_JOB} questions.`);
  }
  const position = existing.length ? Math.max(...existing.map((q) => q.position)) + 1 : 0;
  const { data, error } = await supabase
    .from("job_screening_questions")
    .insert({ question: "", ...patch, job_id: jobId, position })
    .select()
    .single();
  if (error) fail("Error creating screening question", error);
  return data as JobScreeningQuestion;
}

export async function updateJobQuestion(
  jobId: string,
  id: string,
  patch: QuestionPatch,
): Promise<JobScreeningQuestion | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("job_screening_questions")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("job_id", jobId)
    .select()
    .maybeSingle();
  if (error) fail("Error updating screening question", error);
  return data as JobScreeningQuestion | null;
}

export async function deleteJobQuestion(jobId: string, id: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("job_screening_questions")
    .delete()
    .eq("id", id)
    .eq("job_id", jobId);
  if (error) fail("Error deleting screening question", error);
}

// --- Answer library ---------------------------------------------------------

export async function listLibrary(): Promise<AnswerLibraryEntry[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("answer_library")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(500);
  if (error) fail("Error loading answer library", error);
  return (data || []) as AnswerLibraryEntry[];
}

export async function getLibraryEntry(id: string): Promise<AnswerLibraryEntry | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("answer_library")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) fail("Error loading saved answer", error);
  return data as AnswerLibraryEntry | null;
}

export async function createLibraryEntry(
  entry: LibraryPatch & { source_job_id?: string | null; source_company?: string | null },
): Promise<AnswerLibraryEntry> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("answer_library")
    .insert({
      question: entry.question || "",
      notes: entry.notes ?? null,
      answer: entry.answer || "",
      source_job_id: entry.source_job_id ?? null,
      source_company: entry.source_company ?? null,
    })
    .select()
    .single();
  if (error) fail("Error saving answer to library", error);
  return data as AnswerLibraryEntry;
}

export async function updateLibraryEntry(
  id: string,
  patch: LibraryPatch,
): Promise<AnswerLibraryEntry | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("answer_library")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) fail("Error updating saved answer", error);
  return data as AnswerLibraryEntry | null;
}

export async function deleteLibraryEntry(id: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("answer_library").delete().eq("id", id);
  if (error) fail("Error deleting saved answer", error);
}
