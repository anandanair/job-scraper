"use client";

import { useCallback, useEffect, useState } from "react";
import type { AnswerLibraryEntry } from "@/types";

/** Fired after any change to the answer library so every open view reloads it. */
export const ANSWER_LIBRARY_CHANGED = "shortlisted:answer-library-changed";

export function announceLibraryChange() {
  window.dispatchEvent(new Event(ANSWER_LIBRARY_CHANGED));
}

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || fallback);
  return data as T;
}

export async function createLibraryEntryApi(body: {
  question: string;
  notes?: string | null;
  answer?: string | null;
  source_job_id?: string | null;
  source_company?: string | null;
  question_id?: string | null;
}): Promise<AnswerLibraryEntry> {
  const res = await fetch("/api/answer-library", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const { entry } = await readJson<{ entry: AnswerLibraryEntry }>(res, "Couldn't save the answer");
  announceLibraryChange();
  return entry;
}

export async function updateLibraryEntryApi(
  id: string,
  patch: { question?: string; notes?: string | null; answer?: string },
): Promise<AnswerLibraryEntry> {
  const res = await fetch(`/api/answer-library/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  const { entry } = await readJson<{ entry: AnswerLibraryEntry }>(res, "Couldn't update the saved answer");
  announceLibraryChange();
  return entry;
}

export async function deleteLibraryEntryApi(id: string): Promise<void> {
  const res = await fetch(`/api/answer-library/${id}`, { method: "DELETE" });
  await readJson(res, "Couldn't delete the saved answer");
  announceLibraryChange();
}

/** The saved-answer library, kept fresh across views. */
export function useAnswerLibrary() {
  const [entries, setEntries] = useState<AnswerLibraryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/answer-library");
      const data = await readJson<{ entries: AnswerLibraryEntry[] }>(res, "load");
      setEntries(data.entries || []);
    } catch {
      // Suggestions are optional; keep the last list.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const onChange = () => void reload();
    // Initial load runs through the same handler as later change events.
    onChange();
    window.addEventListener(ANSWER_LIBRARY_CHANGED, onChange);
    return () => window.removeEventListener(ANSWER_LIBRARY_CHANGED, onChange);
  }, [reload]);

  return { entries, loading, reload };
}
