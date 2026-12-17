"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, Loader2, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { AnswerLibraryEntry } from "@/types";
import { AutoTextarea } from "./AutoTextarea";
import {
  createLibraryEntryApi,
  deleteLibraryEntryApi,
  updateLibraryEntryApi,
  useAnswerLibrary,
} from "./library";

const fieldClass =
  "w-full rounded-xl border border-input bg-card px-3 py-2 text-xs leading-relaxed text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30";

interface Draft {
  question: string;
  notes: string;
  answer: string;
}

const NEW_ID = "__new__";

/** Searchable, editable list of saved Q&As (the answer library). */
export function LibraryList() {
  const { entries, loading } = useAnswerLibrary();
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ question: "", notes: "", answer: "" });
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) =>
      [e.question, e.notes || "", e.answer, e.source_company || ""].some((t) => t.toLowerCase().includes(q)),
    );
  }, [entries, query]);

  const open = (entry: AnswerLibraryEntry | null) => {
    if (entry && openId === entry.id) {
      setOpenId(null);
      return;
    }
    setOpenId(entry ? entry.id : NEW_ID);
    setDraft(
      entry
        ? { question: entry.question, notes: entry.notes || "", answer: entry.answer }
        : { question: "", notes: "", answer: "" },
    );
  };

  const save = async () => {
    if (!draft.question.trim()) {
      toast.error("Add the question first");
      return;
    }
    if (!draft.answer.trim() && !draft.notes.trim()) {
      toast.error("Add an answer or your notes");
      return;
    }
    setSaving(true);
    try {
      const body = { question: draft.question.trim(), notes: draft.notes.trim() || null, answer: draft.answer.trim() };
      if (openId === NEW_ID) await createLibraryEntryApi(body);
      else if (openId) await updateLibraryEntryApi(openId, body);
      toast.success("Saved answer stored");
      setOpenId(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (entry: AnswerLibraryEntry) => {
    try {
      await deleteLibraryEntryApi(entry.id);
      if (openId === entry.id) setOpenId(null);
      toast("Saved answer deleted", {
        duration: 8000,
        action: {
          label: "Undo",
          onClick: () => {
            void createLibraryEntryApi({
              question: entry.question,
              notes: entry.notes,
              answer: entry.answer,
              source_company: entry.source_company,
            }).catch(() => toast.error("Couldn't restore it"));
          },
        },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't delete");
    }
  };

  const editor = (
    <div className="space-y-2 border-t border-border/60 bg-muted/30 p-3">
      <AutoTextarea
        aria-label="Question"
        value={draft.question}
        onChange={(e) => setDraft((d) => ({ ...d, question: e.target.value }))}
        placeholder="The question, e.g. How do you debug a problem you can't reproduce?"
        className={`${fieldClass} font-medium`}
        maxHeight={140}
        autoFocus={openId === NEW_ID}
      />
      <AutoTextarea
        aria-label="Your notes"
        value={draft.notes}
        onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
        placeholder="Your notes: the real story and facts in your own words. The AI treats these as true and reuses them."
        className={fieldClass}
        maxHeight={240}
      />
      <AutoTextarea
        aria-label="Answer"
        value={draft.answer}
        onChange={(e) => setDraft((d) => ({ ...d, answer: e.target.value }))}
        placeholder="The answer you'd use (optional if you wrote notes)"
        className={`${fieldClass} min-h-20`}
        maxHeight={320}
      />
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setOpenId(null)}
          className="h-8 rounded-full px-3.5 text-xs font-semibold text-muted-foreground hover:bg-surface-raised hover:text-foreground cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="h-8 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
        >
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-subtle-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved answers"
            className="h-9 w-full rounded-full border border-input bg-card pl-8 pr-3 text-xs text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
        </label>
        <button
          type="button"
          onClick={() => open(null)}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
        >
          <Plus className="size-3.5" />
          Add
        </button>
      </div>

      {openId === NEW_ID && <div className="overflow-hidden rounded-xl border border-primary/40">{editor}</div>}

      {loading ? (
        <div className="flex items-center gap-1.5 py-6 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          Loading saved answers...
        </div>
      ) : filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
          {entries.length
            ? "Nothing matches your search."
            : "No saved answers yet. Save a question from the Questions tab, or add one here. Stories that aren't on your resume (like how you debugged something) are the most useful."}
        </p>
      ) : (
        <ul className="overflow-hidden rounded-xl border border-border/70">
          {filtered.map((entry) => (
            <li key={entry.id} className="border-b border-border/60 last:border-b-0">
              <div className="flex items-start gap-2 px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => open(entry)}
                  aria-expanded={openId === entry.id}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-foreground">{entry.question}</span>
                    <ChevronDown
                      className={`size-3.5 shrink-0 text-subtle-foreground transition-transform ${openId === entry.id ? "rotate-180" : ""}`}
                    />
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                    {entry.answer || entry.notes}
                  </span>
                  {entry.source_company && (
                    <span className="mt-1 block text-[10px] text-subtle-foreground">From {entry.source_company}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => remove(entry)}
                  aria-label="Delete saved answer"
                  className="rounded-full p-1.5 text-subtle-foreground hover:bg-danger-soft hover:text-danger cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
              {openId === entry.id && editor}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
