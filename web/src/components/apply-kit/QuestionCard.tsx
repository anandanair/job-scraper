"use client";

import React, { useState } from "react";
import { ArrowUp, Check, Copy, Loader2, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { AutoTextarea } from "./AutoTextarea";

export type TweakMode = "write" | "redo" | "shorter" | "casual" | "custom";

export interface CardState {
  /** Stable React key (the row id once saved). */
  key: string;
  id: string | null;
  question: string;
  notes: string;
  answer: string;
  max_length: number | null;
  library_id: string | null;
  /** True while max_length was filled in from the question text. */
  limitAuto: boolean;
}

const fieldClass =
  "w-full rounded-xl border border-input bg-card px-3 py-2 text-xs max-md:text-base leading-relaxed text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30";

const chipClass =
  "inline-flex h-7 max-md:h-11 max-md:px-3.5 max-md:text-sm items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 text-[11px] font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer";

interface QuestionCardProps {
  card: CardState;
  index: number;
  company: string;
  hasApiKey: boolean;
  busy?: TweakMode;
  copied: boolean;
  /** Copied earlier: keeps the tick. */
  ticked?: boolean;
  autoFocus?: boolean;
  onChange: (patch: Partial<CardState>) => void;
  onBlur: () => void;
  onGenerate: (mode: TweakMode, instruction?: string) => void;
  onCopy: () => void;
  onDelete: () => void;
  /** Extra controls for the card header (e.g. save to library). */
  headerActions?: React.ReactNode;
  /** Shown between "Your take" and the write button (e.g. saved-answer suggestions). */
  suggestions?: React.ReactNode;
}

export function QuestionCard({
  card,
  index,
  company,
  hasApiKey,
  busy,
  copied,
  ticked = false,
  autoFocus,
  onChange,
  onBlur,
  onGenerate,
  onCopy,
  onDelete,
  headerActions,
  suggestions,
}: QuestionCardProps) {
  const [instruction, setInstruction] = useState("");

  const hasQuestion = Boolean(card.question.trim());
  const hasAnswer = Boolean(card.answer.trim());
  const canWrite = hasQuestion && hasApiKey && !busy;
  const over = card.max_length !== null && card.answer.length > card.max_length;

  const sendInstruction = () => {
    const text = instruction.trim();
    if (!text || !canWrite) return;
    onGenerate("custom", text);
    setInstruction("");
  };

  return (
    <article className="rounded-2xl border border-border/70 bg-card p-3 shadow-xs">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[11px] max-md:text-xs font-semibold text-subtle-foreground">Question {index + 1}</span>
        <div className="ml-auto flex items-center gap-1">
          {headerActions}
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete question"
            title="Delete question"
            className="rounded-full p-1.5 max-md:p-3.5 text-subtle-foreground hover:bg-danger-soft hover:text-danger cursor-pointer"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <AutoTextarea
          aria-label="Question"
          value={card.question}
          onChange={(e) => onChange({ question: e.target.value })}
          onBlur={onBlur}
          placeholder={`Paste the question from the form, e.g. "Why ${company}?"`}
          className={`${fieldClass} font-medium`}
          maxHeight={160}
          autoFocus={autoFocus}
        />
        <AutoTextarea
          aria-label="Your take"
          value={card.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          onBlur={onBlur}
          placeholder="Your take (optional): jot down what you'd say in your own words. Rough notes are fine, the answer will be built around them."
          className={`${fieldClass} bg-muted/40`}
          maxHeight={220}
        />
        {suggestions}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {!hasAnswer && (
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => onGenerate("write")}
            title={hasApiKey ? undefined : "Add an AI key in Settings first"}
            className="inline-flex h-8 max-md:h-11 max-md:text-sm items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
            {busy ? "Writing..." : "Write answer"}
          </button>
        )}
        <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] max-md:text-sm text-muted-foreground">
          Limit
          <input
            type="number"
            min={20}
            inputMode="numeric"
            value={card.max_length ?? ""}
            onChange={(e) => onChange({ max_length: e.target.value ? Number(e.target.value) : null })}
            onBlur={onBlur}
            placeholder="none"
            className="h-7 max-md:h-11 max-md:w-20 w-16 rounded-lg border border-input bg-card px-2 text-[11px] text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none"
          />
          chars
        </label>
      </div>

      {hasAnswer && (
        <div className="mt-3 space-y-2">
          <div className="relative">
            <AutoTextarea
              aria-label="Answer"
              value={card.answer}
              onChange={(e) => onChange({ answer: e.target.value })}
              onBlur={onBlur}
              disabled={Boolean(busy)}
              className={`${fieldClass} min-h-24 border-primary/40 text-[13px] max-md:text-base leading-6 disabled:opacity-60`}
              maxHeight={520}
            />
            {busy && (
              <span className="absolute inset-0 flex items-center justify-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                Rewriting...
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" disabled={!canWrite} onClick={() => onGenerate("redo")} className={chipClass}>
              <RotateCcw className="size-3" />
              Redo
            </button>
            <button type="button" disabled={!canWrite} onClick={() => onGenerate("shorter")} className={chipClass}>
              Shorter
            </button>
            <button type="button" disabled={!canWrite} onClick={() => onGenerate("casual")} className={chipClass}>
              More casual
            </button>
            <span className={`ml-auto text-[11px] max-md:text-xs tabular-nums ${over ? "font-semibold text-danger" : "text-subtle-foreground"}`}>
              {card.answer.length}
              {card.max_length ? ` / ${card.max_length}` : ""} chars
            </span>
            <button
              type="button"
              onClick={onCopy}
              className="inline-flex h-8 max-md:h-11 max-md:text-sm items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
            >
              {copied || ticked ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendInstruction();
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Change it like this... (e.g. mention my SQL work)"
              className="h-8 max-md:h-11 min-w-0 flex-1 rounded-full border border-input bg-card px-3 text-xs text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
            />
            <button
              type="submit"
              aria-label="Apply change"
              disabled={!instruction.trim() || !canWrite}
              className="inline-flex size-8 max-md:size-11 shrink-0 items-center justify-center rounded-full bg-inverse text-inverse-foreground hover:bg-inverse-hover disabled:opacity-40 cursor-pointer"
            >
              <ArrowUp className="size-3.5" />
            </button>
          </form>
        </div>
      )}
    </article>
  );
}
