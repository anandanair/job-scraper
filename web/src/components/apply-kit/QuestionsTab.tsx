"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { BookmarkCheck, BookmarkPlus, ChevronDown, Loader2, Plus, SlidersHorizontal, X } from "lucide-react";
import { toast } from "sonner";
import type { AnswerLibraryEntry, Job, JobScreeningQuestion, ScreeningVault } from "@/types";
import { detectCharLimit } from "@/lib/screening/answer";
import { rankLibraryMatches } from "@/lib/screening/match";
import { createLibraryEntryApi, updateLibraryEntryApi, useAnswerLibrary } from "./library";
import { sectionLabel } from "@/components/shared/surfaces";
import { CopyRow, copyToClipboard } from "./CopyRow";
import { filledFacts } from "./facts";
import { QuestionCard, type CardState, type TweakMode } from "./QuestionCard";
import { SavedAnswersDialog, type SavedAnswersTab } from "./SavedAnswersDialog";

const SAVE_DELAY_MS = 800;

const TWEAKS: Record<Exclude<TweakMode, "write" | "redo">, string> = {
  shorter: "Make it noticeably shorter, about two thirds of the length. Keep the strongest point and cut the rest.",
  casual: "Make it more relaxed and conversational, like talking to a colleague, while staying professional.",
  custom: "",
};

function toCard(q: JobScreeningQuestion): CardState {
  return {
    key: q.id,
    id: q.id,
    question: q.question || "",
    notes: q.notes || "",
    answer: q.answer || "",
    max_length: q.max_length,
    library_id: q.library_id,
    limitAuto: false,
  };
}

function emptyCard(): CardState {
  return {
    key: `new_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    id: null,
    question: "",
    notes: "",
    answer: "",
    max_length: null,
    library_id: null,
    limitAuto: false,
  };
}

/** The saved row id, so the tick is still right after a reload. */
const answerId = (c: CardState) => `answer_${c.id ?? c.key}`;

const isBlank = (c: CardState) => !c.question.trim() && !c.notes.trim() && !c.answer.trim();

const payload = (c: CardState) => ({
  question: c.question,
  notes: c.notes || null,
  answer: c.answer || null,
  max_length: c.max_length,
});

interface QuestionsTabProps {
  job: Job;
  hasApiKey: boolean;
  screeningVault: ScreeningVault;
  onSaveVault: (vault: ScreeningVault) => Promise<void>;
  /** Ids copied earlier (ticks that stay) and a call for each new copy. */
  copiedIds?: string[];
  onCopied?: (id: string) => void;
}

export function QuestionsTab({ job, hasApiKey, screeningVault, onSaveVault, copiedIds = [], onCopied }: QuestionsTabProps) {
  const [cards, setCards] = useState<CardState[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Record<string, TweakMode | undefined>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [factsOpen, setFactsOpen] = useState(false);
  const [dialogTab, setDialogTab] = useState<SavedAnswersTab | null>(null);
  const [savingToLibrary, setSavingToLibrary] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<Record<string, string[]>>({});
  const { entries: library } = useAnswerLibrary();
  const [focusKey, setFocusKey] = useState<string | null>(null);

  const cardsRef = useRef<CardState[]>([]);
  const idByKey = useRef(new Map<string, string>());
  const creating = useRef(new Map<string, Promise<string | null>>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const base = `/api/jobs/${job.job_id}/questions`;

  // cardsRef is the source of truth so async saves always read the latest edits.
  const commit = useCallback((updater: (prev: CardState[]) => CardState[]) => {
    const next = updater(cardsRef.current);
    cardsRef.current = next;
    setCards(next);
  }, []);

  // Load saved cards (or start with one empty card).
  useEffect(() => {
    let active = true;
    fetch(base)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("load"))))
      .then((data: { questions: JobScreeningQuestion[] }) => {
        if (!active) return;
        const loaded = (data.questions || []).map(toCard);
        loaded.forEach((c) => c.id && idByKey.current.set(c.key, c.id));
        commit(() => (loaded.length ? loaded : [emptyCard()]));
      })
      .catch(() => {
        if (!active) return;
        toast.error("Couldn't load your saved questions");
        commit(() => [emptyCard()]);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [base, commit]);

  const ensureId = useCallback(
    async (key: string): Promise<string | null> => {
      const known = idByKey.current.get(key);
      if (known) return known;
      const inflight = creating.current.get(key);
      if (inflight) return inflight;
      const card = cardsRef.current.find((c) => c.key === key);
      if (!card) return null;
      const p = fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload(card)),
      })
        .then(async (r) => {
          const data = await r.json();
          if (!r.ok) throw new Error(data?.error || "Couldn't save the question");
          const id = data.question.id as string;
          idByKey.current.set(key, id);
          commit((prev) => prev.map((c) => (c.key === key ? { ...c, id } : c)));
          return id;
        })
        .finally(() => creating.current.delete(key));
      creating.current.set(key, p);
      return p;
    },
    [base, commit],
  );

  const saveNow = useCallback(
    async (key: string, keepalive = false) => {
      const card = cardsRef.current.find((c) => c.key === key);
      if (!card) return;
      try {
        const known = idByKey.current.get(key);
        if (!known) {
          if (isBlank(card)) return;
          await ensureId(key); // POST carries the current fields
          return;
        }
        const r = await fetch(`${base}/${known}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload(card)),
          keepalive,
        });
        if (!r.ok) throw new Error("save");
      } catch {
        toast.error("Couldn't save your question", { id: "question-save-error" });
      }
    },
    [base, ensureId],
  );

  const scheduleSave = useCallback(
    (key: string, delay = SAVE_DELAY_MS) => {
      const t = timers.current.get(key);
      if (t) clearTimeout(t);
      timers.current.set(
        key,
        setTimeout(() => {
          timers.current.delete(key);
          void saveNow(key);
        }, delay),
      );
    },
    [saveNow],
  );

  // Flush pending edits when leaving the job / tab.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((t, key) => {
        clearTimeout(t);
        void saveNow(key, true);
      });
      pending.clear();
    };
  }, [saveNow]);

  const updateCard = useCallback(
    (key: string, patch: Partial<CardState>) => {
      commit((prev) =>
        prev.map((c) => {
          if (c.key !== key) return c;
          const next = { ...c, ...patch };
          // Fill the limit from the question text ("max 500 characters") unless the user set one.
          if (patch.question !== undefined && (c.max_length === null || c.limitAuto)) {
            const detected = detectCharLimit(patch.question);
            next.max_length = detected;
            next.limitAuto = detected !== null;
          }
          if (patch.max_length !== undefined) next.limitAuto = false;
          return next;
        }),
      );
      scheduleSave(key);
    },
    [commit, scheduleSave],
  );

  const addCard = () => {
    const card = emptyCard();
    commit((prev) => [...prev, card]);
    setFocusKey(card.key);
  };

  const removeCard = async (key: string) => {
    const card = cardsRef.current.find((c) => c.key === key);
    if (!card) return;
    const index = cardsRef.current.indexOf(card);
    const t = timers.current.get(key);
    if (t) clearTimeout(t);
    timers.current.delete(key);
    commit((prev) => {
      const rest = prev.filter((c) => c.key !== key);
      return rest.length ? rest : [emptyCard()];
    });
    const id = idByKey.current.get(key);
    idByKey.current.delete(key);
    if (!id) return;
    try {
      const r = await fetch(`${base}/${id}`, { method: "DELETE" });
      if (!r.ok) throw new Error("delete");
    } catch {
      toast.error("Couldn't delete the question");
      return;
    }
    if (isBlank(card)) return;
    toast("Question deleted", {
      duration: 8000,
      action: {
        label: "Undo",
        onClick: () => {
          const restored = { ...card, key: emptyCard().key, id: null };
          commit((prev) => {
            const list = prev.filter((c) => !isBlank(c) || c.id);
            list.splice(Math.min(index, list.length), 0, restored);
            return list;
          });
          void saveNow(restored.key);
        },
      },
    });
  };

  const generate = async (key: string, mode: TweakMode, instruction?: string) => {
    const card = cardsRef.current.find((c) => c.key === key);
    if (!card || !card.question.trim() || busy[key]) return;
    const revising = mode !== "write" && mode !== "redo" && card.answer.trim();
    const previous = card.answer;
    setBusy((b) => ({ ...b, [key]: mode }));
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/screening-answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: card.question.trim(),
          notes: card.notes.trim() || undefined,
          maxLength: card.max_length ?? undefined,
          currentAnswer: revising ? card.answer : undefined,
          instruction: revising ? (mode === "custom" ? instruction : TWEAKS[mode as "shorter" | "casual"]) : undefined,
          excludeLibraryId: card.library_id ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Couldn't write the answer");
      const answer = (data.answer as string) || "";
      updateCard(key, { answer });
      scheduleSave(key, 0);
      if (previous.trim()) {
        toast.success("Answer updated", {
          duration: 8000,
          action: { label: "Undo", onClick: () => updateCard(key, { answer: previous }) },
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't write the answer");
    } finally {
      setBusy((b) => ({ ...b, [key]: undefined }));
    }
  };

  const copy = async (id: string, value: string) => {
    if (!value) return;
    if (await copyToClipboard(value)) {
      setCopiedId(id);
      onCopied?.(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } else {
      toast.error("Couldn't copy. Your browser blocked the clipboard.");
    }
  };

  const saveToLibrary = async (key: string) => {
    const card = cardsRef.current.find((c) => c.key === key);
    if (!card || savingToLibrary) return;
    if (!card.question.trim()) {
      toast.error("Add the question first");
      return;
    }
    if (!card.answer.trim() && !card.notes.trim()) {
      toast.error("Write an answer or your take first");
      return;
    }
    setSavingToLibrary(key);
    try {
      const fields = { question: card.question.trim(), notes: card.notes.trim() || null, answer: card.answer.trim() };
      if (card.library_id) {
        await updateLibraryEntryApi(card.library_id, fields);
        toast.success("Saved answer updated");
      } else {
        const t = timers.current.get(key);
        if (t) clearTimeout(t);
        timers.current.delete(key);
        await saveNow(key);
        const questionId = idByKey.current.get(key) ?? null;
        const entry = await createLibraryEntryApi({
          ...fields,
          source_job_id: job.job_id,
          source_company: job.company,
          question_id: questionId,
        });
        commit((prev) => prev.map((c) => (c.key === key ? { ...c, library_id: entry.id } : c)));
        toast.success("Saved for future applications", {
          description: "Similar questions will reuse it.",
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save the answer");
    } finally {
      setSavingToLibrary(null);
    }
  };

  const ignoreWords = [job.company, ...library.map((e) => e.source_company || "")];
  const matchesFor = (card: CardState) =>
    card.question.trim()
      ? rankLibraryMatches(card.question, library, { excludeIds: [card.library_id], ignoreWords })
          .map((m) => m.entry)
          .filter((e) => !(dismissed[card.key] || []).includes(e.id))
          .filter((e) => e.answer.trim() !== card.answer.trim())
      : [];

  const facts = filledFacts(screeningVault);

  return (
    <div className="flex flex-col gap-3">
      {/* Saved answers: one line, opens on demand */}
      <section className="rounded-xl border border-border/70">
        <div className="flex items-center gap-2 px-3 py-2 max-md:py-0">
          <button
            type="button"
            onClick={() => setFactsOpen((v) => !v)}
            disabled={facts.length === 0}
            aria-expanded={factsOpen}
            className="flex min-w-0 flex-1 items-center gap-2 max-md:min-h-12 text-left cursor-pointer disabled:cursor-default"
          >
            <span className={sectionLabel}>Saved answers</span>
            <span className="truncate text-[11px] text-muted-foreground">
              {facts.length ? `${facts.length} saved` : "Notice period, work rights, salary"}
            </span>
            {facts.length > 0 && (
              <ChevronDown
                className={`size-3.5 shrink-0 text-subtle-foreground transition-transform ${factsOpen ? "rotate-180" : ""}`}
              />
            )}
          </button>
          <button
            type="button"
            onClick={() => setDialogTab("facts")}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] max-md:h-11 max-md:text-sm font-semibold text-primary hover:bg-primary-soft cursor-pointer"
          >
            <SlidersHorizontal className="size-3" />
            {facts.length ? "Edit" : "Add"}
          </button>
        </div>
        {factsOpen && facts.length > 0 && (
          <ul className="border-t border-border/60">
            {facts.map((f) => (
              <li key={f.key} className="border-b border-border/60 last:border-b-0">
                <CopyRow
                  label={f.label}
                  value={f.value}
                  copied={copiedId === `fact_${f.key}`}
                  ticked={copiedIds.includes(`fact_${f.key}`)}
                  onCopy={() => copy(`fact_${f.key}`, f.value)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {loading ? (
        <div className="flex items-center gap-1.5 py-6 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          Loading your questions...
        </div>
      ) : (
        <>
          {cards.map((card, i) => (
            <QuestionCard
              key={card.key}
              card={card}
              index={i}
              company={job.company}
              hasApiKey={hasApiKey}
              busy={busy[card.key]}
              copied={copiedId === answerId(card)}
              ticked={copiedIds.includes(answerId(card))}
              autoFocus={focusKey === card.key}
              onChange={(patch) => updateCard(card.key, patch)}
              onBlur={() => scheduleSave(card.key, 0)}
              onGenerate={(mode, instruction) => generate(card.key, mode, instruction)}
              onCopy={() => copy(answerId(card), card.answer)}
              onDelete={() => removeCard(card.key)}
              headerActions={
                <button
                  type="button"
                  onClick={() => saveToLibrary(card.key)}
                  disabled={savingToLibrary === card.key}
                  title={
                    card.library_id
                      ? "Saved for future applications. Click to update it with this version."
                      : "Save for future applications"
                  }
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] max-md:h-11 max-md:px-3 max-md:text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                    card.library_id
                      ? "text-primary hover:bg-primary-soft"
                      : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
                  }`}
                >
                  {savingToLibrary === card.key ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : card.library_id ? (
                    <BookmarkCheck className="size-3.5" />
                  ) : (
                    <BookmarkPlus className="size-3.5" />
                  )}
                  {card.library_id ? "Saved" : "Save"}
                </button>
              }
              suggestions={
                <LibrarySuggestions
                  matches={matchesFor(card)}
                  onUseNotes={(e) => {
                    const take = e.notes?.trim() || e.answer;
                    updateCard(card.key, { notes: card.notes.trim() ? `${card.notes.trim()}\n${take}` : take });
                  }}
                  onUseAnswer={(e) => updateCard(card.key, { answer: e.answer })}
                  onDismiss={(e) =>
                    setDismissed((d) => ({ ...d, [card.key]: [...(d[card.key] || []), e.id] }))
                  }
                  onBrowse={() => setDialogTab("library")}
                />
              }
            />
          ))}
          <button
            type="button"
            onClick={addCard}
            className="inline-flex h-9 max-md:h-12 max-md:text-sm items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-xs font-semibold text-muted-foreground hover:border-primary/60 hover:text-primary cursor-pointer"
          >
            <Plus className="size-3.5" />
            Add question
          </button>
        </>
      )}

      <SavedAnswersDialog
        open={dialogTab !== null}
        onOpenChange={(open) => !open && setDialogTab(null)}
        initialTab={dialogTab ?? "facts"}
        vault={screeningVault}
        onSaveVault={onSaveVault}
      />
    </div>
  );
}

/** "You answered something like this before": saved answers that match the question. */
function LibrarySuggestions({
  matches,
  onUseNotes,
  onUseAnswer,
  onDismiss,
  onBrowse,
}: {
  matches: AnswerLibraryEntry[];
  onUseNotes: (e: AnswerLibraryEntry) => void;
  onUseAnswer: (e: AnswerLibraryEntry) => void;
  onDismiss: (e: AnswerLibraryEntry) => void;
  onBrowse: () => void;
}) {
  if (!matches.length) return null;
  const chip =
    "rounded-full px-2 py-0.5 text-[11px] max-md:h-11 max-md:text-sm font-semibold text-primary hover:bg-primary-soft cursor-pointer";
  return (
    <div className="rounded-xl border border-primary-border/70 bg-primary-soft/40 px-3 py-2">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] font-semibold text-primary-soft-foreground">
          You answered something like this before
        </span>
        <button type="button" onClick={onBrowse} className="text-[11px] max-md:h-11 max-md:text-sm text-muted-foreground hover:text-foreground cursor-pointer">
          See all
        </button>
      </div>
      <ul className="space-y-1">
        {matches.map((e) => (
          <li key={e.id} className="flex items-center gap-1.5 max-md:flex-wrap">
            <span className="min-w-0 flex-1 truncate text-xs max-md:basis-full max-md:text-sm text-foreground-secondary" title={e.answer || e.notes || ""}>
              {e.question}
              {e.source_company && <span className="text-subtle-foreground"> · {e.source_company}</span>}
            </span>
            <button type="button" onClick={() => onUseNotes(e)} className={chip} title="Add it to your take so the AI builds on it">
              Use as my take
            </button>
            {e.answer.trim() && (
              <button type="button" onClick={() => onUseAnswer(e)} className={chip} title="Put this exact answer in">
                Use exact
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(e)}
              aria-label="Hide suggestion"
              className="rounded-full p-1 max-md:ml-auto max-md:p-3.5 text-subtle-foreground hover:bg-surface-raised hover:text-foreground cursor-pointer"
            >
              <X className="size-3" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
