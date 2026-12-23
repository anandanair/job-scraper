"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { toast } from "sonner";
import { copyToClipboard } from "@/lib/clipboard";
import {
  Check,
  Copy,
  Download,
  Loader2,
  MoreHorizontal,
  PenLine,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import type { CoverLetter, CoverLetterTone } from "@/types";
import { emitCoverLetterChanged, letterStats } from "@/lib/cover-letter-events";
import { getCompanyAvatarClass, getCompanyInitials } from "@/lib/applied-status";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useDismiss } from "@/components/shared/surfaces";
import type { CoverLetterJob } from "./CoverLetterProvider";

const TONES: { id: CoverLetterTone; label: string; hint: string }[] = [
  { id: "confident_professional", label: "Confident", hint: "Balanced and results-focused" },
  { id: "executive", label: "Leadership", hint: "Big picture, impact and strategy" },
  { id: "technical", label: "Technical", hint: "Tools, systems and how you build" },
  { id: "short_note", label: "Short note", hint: "About 150 words, for messages and small forms" },
];

const QUICK_EDITS = [
  { label: "Shorter", prompt: "Make it noticeably shorter and tighter. Keep the strongest points." },
  { label: "Warmer", prompt: "Make the tone warmer and more personable, still professional." },
  { label: "More confident", prompt: "Make it more confident and direct. Remove hedging." },
  { label: "More specific", prompt: "Make it more specific to this job: tie my experience to the job's main requirements." },
];

const WRITING_STEPS = [
  "Reading the job post…",
  "Picking your strongest experience…",
  "Writing your letter…",
  "Polishing the wording…",
];

type SaveState = "saved" | "unsaved" | "saving";

interface CoverLetterSheetProps {
  job: CoverLetterJob;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function CoverLetterSheet({ job, open, onOpenChange }: CoverLetterSheetProps) {
  const confirm = useConfirm();
  const [loading, setLoading] = useState(true);
  const [letter, setLetter] = useState<CoverLetter | null>(null);
  const [content, setContent] = useState("");
  const [tone, setTone] = useState<CoverLetterTone>("confident_professional");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [writing, setWriting] = useState<null | "new" | "edit">(null);
  const [step, setStep] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [customEdit, setCustomEdit] = useState("");
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [startingOver, setStartingOver] = useState(false);
  const savedContentRef = useRef("");
  const saveTimer = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useDismiss(menuRef, menuOpen, closeMenu);

  // Load the saved letter once per job.
  useEffect(() => {
    let active = true;
    fetch(`/api/jobs/${job.job_id}/cover-letter`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const cl: CoverLetter | null = data?.cover_letter ?? null;
        setLetter(cl);
        setContent(cl?.content ?? "");
        savedContentRef.current = cl?.content ?? "";
        if (cl?.tone) setTone(cl.tone);
      })
      .catch(() => active && toast.error("Couldn't load your cover letter"))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [job.job_id]);

  // Rotate the "writing" messages while the AI works.
  useEffect(() => {
    if (!writing) return;
    setStep(0);
    const id = window.setInterval(() => setStep((s) => Math.min(s + 1, WRITING_STEPS.length - 1)), 3500);
    return () => window.clearInterval(id);
  }, [writing]);

  const persist = useCallback(
    async (text: string, toneId: CoverLetterTone) => {
      if (!text.trim()) return;
      setSaveState("saving");
      try {
        const res = await fetch(`/api/jobs/${job.job_id}/cover-letter`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: text, tone: toneId }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "Couldn't save");
        savedContentRef.current = text;
        setLetter(data.cover_letter);
        setSaveState((s) => (s === "saving" ? "saved" : s));
        emitCoverLetterChanged({ jobId: job.job_id, content: text });
      } catch (err) {
        setSaveState("unsaved");
        toast.error(err instanceof Error ? err.message : "Couldn't save your changes");
      }
    },
    [job.job_id],
  );

  // Autosave a moment after typing stops.
  const onEdit = (text: string) => {
    setContent(text);
    setSaveState(text === savedContentRef.current ? "saved" : "unsaved");
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      if (text !== savedContentRef.current) void persist(text, tone);
    }, 1200);
  };

  const flushSave = () => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    if (content.trim() && content !== savedContentRef.current) void persist(content, tone);
  };

  const write = async (opts: { instructions?: string; revise?: boolean } = {}) => {
    if (writing) return;
    flushSave();
    setWriting(opts.revise ? "edit" : "new");
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/cover-letter`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tone,
          customInstructions: opts.instructions ?? note,
          currentLetter: opts.revise ? content : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || data?.details || "Couldn't write the letter");
      const cl: CoverLetter = data.cover_letter;
      setLetter(cl);
      setContent(cl.content);
      savedContentRef.current = cl.content;
      setSaveState("saved");
      setStartingOver(false);
      setCustomEdit("");
      emitCoverLetterChanged({ jobId: job.job_id, content: cl.content });
      toast.success(opts.revise ? "Letter updated" : "Your cover letter is ready", {
        description: opts.revise ? undefined : "Read it through and make it sound like you.",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't write the letter");
    } finally {
      setWriting(null);
    }
  };

  const copy = async () => {
    const ok = await copyToClipboard(content);
    if (ok) {
      setCopied(true);
      toast.success("Copied", { description: "Paste it into the application form." });
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error("Couldn't copy to the clipboard");
    }
  };

  const remove = async () => {
    setMenuOpen(false);
    const ok = await confirm({
      title: "Delete this cover letter?",
      description: "You can write a new one any time.",
      tone: "danger",
      confirmLabel: "Delete",
      cancelLabel: "Keep it",
    });
    if (!ok) return;
    const res = await fetch(`/api/jobs/${job.job_id}/cover-letter`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Couldn't delete the letter");
      return;
    }
    setLetter(null);
    setContent("");
    savedContentRef.current = "";
    setSaveState("saved");
    emitCoverLetterChanged({ jobId: job.job_id, content: null });
    toast.success("Cover letter deleted");
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) flushSave();
    onOpenChange(next);
  };

  const stats = letterStats(content);
  const hasLetter = Boolean(letter) && !startingOver;
  const toneLabel = TONES.find((t) => t.id === tone)?.label ?? "Confident";

  return (
    <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px] transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <DialogPrimitive.Popup className="fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-background shadow-2xl outline-none transition-transform duration-300 ease-out data-[ending-style]:translate-x-full data-[starting-style]:translate-x-full sm:max-w-[720px] sm:rounded-l-3xl sm:border-l sm:border-border/70">
          {/* Header */}
          <div className="flex shrink-0 items-center gap-3 border-b border-border/70 px-4 py-3 sm:px-6">
            <span
              className={`flex size-9 shrink-0 items-center justify-center rounded-full bg-linear-to-br text-[11px] font-bold ${getCompanyAvatarClass(job.company)}`}
              aria-hidden
            >
              {getCompanyInitials(job.company)}
            </span>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="truncate text-sm font-bold text-foreground">
                Cover letter
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="truncate text-xs text-muted-foreground">
                {job.job_title} · {job.company}
              </DialogPrimitive.Description>
            </div>
            {hasLetter && !writing && (
              <span className="hidden items-center gap-1 text-[11px] font-medium text-muted-foreground sm:inline-flex" aria-live="polite">
                {saveState === "saving" ? (
                  <>
                    <Loader2 className="size-3 animate-spin" /> Saving…
                  </>
                ) : saveState === "unsaved" ? (
                  <>
                    <span className="size-1.5 rounded-full bg-warning" /> Not saved yet
                  </>
                ) : (
                  <>
                    <Check className="size-3 text-success" /> Saved
                  </>
                )}
              </span>
            )}
            {hasLetter && (
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
                  aria-label="More options"
                  aria-expanded={menuOpen}
                >
                  <MoreHorizontal className="size-4" />
                </button>
                {menuOpen && (
                  <div
                    style={{ animation: "var(--animate-pop-in)" }}
                    className="absolute right-0 top-full z-10 mt-1 w-52 overflow-hidden rounded-2xl border border-border bg-popover p-1 shadow-xl"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setStartingOver(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-foreground-secondary hover:bg-muted cursor-pointer"
                    >
                      <RotateCcw className="size-3.5" /> Start over with a new style
                    </button>
                    <button
                      type="button"
                      onClick={remove}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-danger hover:bg-danger-soft cursor-pointer"
                    >
                      <Trash2 className="size-3.5" /> Delete letter
                    </button>
                  </div>
                )}
              </div>
            )}
            <DialogPrimitive.Close
              className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
              aria-label="Close"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>

          {/* Body */}
          <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar bg-muted/40">
            {loading ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin" /> Loading…
              </div>
            ) : writing === "new" ? (
              <WritingState step={step} />
            ) : !hasLetter ? (
              <div className="mx-auto flex max-w-lg flex-col px-5 py-8 sm:py-12" style={{ animation: "var(--animate-card-enter)" }}>
                <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                  <PenLine className="size-6" />
                </span>
                <h2 className="mt-4 text-center text-xl font-bold tracking-tight text-foreground">
                  {startingOver ? "Write it again" : "Get a cover letter in seconds"}
                </h2>
                <p className="mx-auto mt-1.5 max-w-sm text-center text-sm text-muted-foreground">
                  Written from your main resume for {job.company}. You can edit every word after.
                </p>

                <p className="mt-7 mb-2 text-xs font-semibold text-foreground-secondary">Pick a style</p>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Letter style">
                  {TONES.map((t) => {
                    const active = tone === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setTone(t.id)}
                        className={`rounded-2xl border px-3.5 py-3 text-left transition-all cursor-pointer ${
                          active
                            ? "border-primary bg-primary-soft/50 shadow-xs ring-1 ring-primary/30"
                            : "border-border/70 bg-card hover:border-border-strong"
                        }`}
                      >
                        <span className={`block text-sm font-semibold ${active ? "text-primary-soft-foreground" : "text-foreground"}`}>
                          {t.label}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{t.hint}</span>
                      </button>
                    );
                  })}
                </div>

                {showNote ? (
                  <textarea
                    autoFocus
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Anything to mention? e.g. I'm relocating to Singapore, or focus on my customer support work."
                    className="mt-3 w-full rounded-2xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/25"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowNote(true)}
                    className="mt-3 self-start text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    + Add a note for the AI (optional)
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => write()}
                  className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 cursor-pointer"
                >
                  <Sparkles className="size-4" />
                  Write my letter
                </button>
                {startingOver ? (
                  <button
                    type="button"
                    onClick={() => setStartingOver(false)}
                    className="mt-2 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    Keep my current letter
                  </button>
                ) : (
                  <p className="mt-2 text-center text-[11px] text-subtle-foreground">
                    Takes about 15 seconds. Only uses facts from your resume.
                  </p>
                )}
              </div>
            ) : (
              <div className="mx-auto max-w-2xl px-4 py-5 sm:px-6 sm:py-6" style={{ animation: "var(--animate-card-enter)" }}>
                {/* Quick edits */}
                <div className="mb-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                    <Wand2 className="size-3.5 text-primary" /> Quick edits
                  </span>
                  {QUICK_EDITS.map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      disabled={Boolean(writing)}
                      onClick={() => write({ instructions: q.prompt, revise: true })}
                      className="inline-flex h-7 items-center rounded-full border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-primary-border hover:bg-primary-soft/40 hover:text-primary-soft-foreground disabled:opacity-50 cursor-pointer"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (customEdit.trim()) void write({ instructions: customEdit.trim(), revise: true });
                  }}
                  className="mb-4 flex items-center gap-1.5 rounded-full border border-border/70 bg-card py-1 pl-4 pr-1 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/25"
                >
                  <input
                    value={customEdit}
                    onChange={(e) => setCustomEdit(e.target.value)}
                    disabled={Boolean(writing)}
                    placeholder="Ask for a change, e.g. mention my AWS certificate"
                    className="min-w-0 flex-1 border-0 bg-transparent p-0 text-xs text-foreground shadow-none outline-none ring-0 placeholder:text-subtle-foreground focus:outline-none focus:ring-0"
                  />
                  <button
                    type="submit"
                    disabled={!customEdit.trim() || Boolean(writing)}
                    className="inline-flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity disabled:opacity-40 cursor-pointer"
                    aria-label="Apply change"
                  >
                    <Send className="size-3.5" />
                  </button>
                </form>

                {/* The letter */}
                <div className="relative">
                  <textarea
                    value={content}
                    onChange={(e) => onEdit(e.target.value)}
                    onBlur={flushSave}
                    disabled={Boolean(writing)}
                    aria-label="Cover letter text"
                    spellCheck
                    className="field-sizing-content min-h-[60vh] w-full resize-none rounded-2xl border border-border/70 bg-card px-6 py-7 text-[15px] leading-7 text-foreground shadow-sm focus:border-primary-border focus:outline-none focus:ring-2 focus:ring-ring/20 disabled:opacity-60 sm:px-10 sm:py-9"
                  />
                  {writing === "edit" && (
                    <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-card/70 backdrop-blur-[2px]">
                      <span className="inline-flex items-center gap-2 rounded-full bg-card px-4 py-2 text-xs font-semibold text-foreground-secondary shadow-md">
                        <Loader2 className="size-3.5 animate-spin text-primary" /> Updating your letter…
                      </span>
                    </div>
                  )}
                </div>
                <p className="mt-2 text-center text-[11px] text-subtle-foreground">
                  {toneLabel} style · Changes save on their own
                </p>
              </div>
            )}
          </div>

          {/* Footer actions */}
          {hasLetter && !loading && writing !== "new" && (
            <div className="flex shrink-0 items-center gap-2 border-t border-border/70 bg-card/80 px-4 py-3 backdrop-blur-sm sm:px-6">
              <span className="text-xs tabular-nums text-muted-foreground">
                {stats.words} words · {stats.minutes} min read
              </span>
              <a
                href={`/api/jobs/${job.job_id}/cover-letter/pdf?download=true`}
                onClick={flushSave}
                className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3.5 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised"
              >
                <Download className="size-3.5" />
                <span className="max-sm:sr-only">PDF</span>
              </a>
              <button
                type="button"
                onClick={copy}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 cursor-pointer"
              >
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copied ? "Copied" : "Copy letter"}
              </button>
            </div>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Paper with lines that fill in while the AI writes. */
function WritingState({ step }: { step: number }) {
  const widths = [38, 92, 100, 86, 0, 100, 95, 100, 72, 0, 100, 89, 64, 0, 30, 24];
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
      <p className="mb-4 flex items-center justify-center gap-2 text-sm font-semibold text-foreground-secondary" aria-live="polite">
        <Sparkles className="size-4 animate-pulse text-primary" />
        {WRITING_STEPS[step]}
      </p>
      <div className="rounded-2xl border border-border/70 bg-card px-6 py-8 shadow-sm sm:px-10">
        <div className="space-y-3">
          {widths.map((w, i) =>
            w === 0 ? (
              <div key={i} className="h-2" />
            ) : (
              <div
                key={i}
                className="h-2.5 animate-pulse rounded-full bg-surface-raised"
                style={{ width: `${w}%`, animationDelay: `${i * 90}ms` }}
              />
            ),
          )}
        </div>
      </div>
    </div>
  );
}
