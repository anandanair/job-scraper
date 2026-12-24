"use client";

import { useId, useState } from "react";
import { FileText, Plus, X } from "lucide-react";
import { segmentItem, segmentTrack } from "@/components/shared/surfaces";
import { PLAN_LIMITS, type LikeWeight, type PlanLike } from "@/lib/plan/types";
import { FieldLabel, planInput } from "./fields";

const WEIGHTS: { id: LikeWeight; label: string }[] = [
  { id: "important", label: "Important" },
  { id: "nice", label: "Nice to have" },
];

/** What the user would like in a job, each with how much it matters. */
export function LikesField({ likes, onChange }: { likes: PlanLike[]; onChange: (likes: PlanLike[]) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const full = likes.length >= PLAN_LIMITS.likes;

  const add = () => {
    const value = text.replace(/\s+/g, " ").trim();
    setText("");
    if (!value || full || likes.some((l) => l.text.toLowerCase() === value.toLowerCase())) return;
    onChange([...likes, { text: value, about: "job", weight: "nice", guessed: false }]);
  };

  return (
    <div className="space-y-3">
      <FieldLabel htmlFor={id} hint="One thing each, such as “Small team” or “Mentoring”. Important ones count double.">
        What makes a job better
      </FieldLabel>
      {likes.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {likes.map((like) => (
            <li key={like.text} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2 pl-3.5 pr-2">
              <span className="min-w-32 flex-1 break-words text-sm text-foreground">
                {like.text}
                {like.guessed && (
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <FileText className="size-3.5 shrink-0" aria-hidden /> Guessed from your resume
                  </span>
                )}
              </span>
              <span className="flex items-center gap-1">
                <span className={segmentTrack} role="group" aria-label={`How much “${like.text}” matters`}>
                  {WEIGHTS.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      aria-pressed={like.weight === w.id}
                      // Choosing how much it matters also confirms a guess.
                      onClick={() => onChange(likes.map((l) => (l === like ? { ...l, weight: w.id, guessed: false } : l)))}
                      className={`${segmentItem(like.weight === w.id)} max-md:h-9`}
                    >
                      {w.label}
                    </button>
                  ))}
                </span>
                <button
                  type="button"
                  onClick={() => onChange(likes.filter((l) => l !== like))}
                  aria-label={`Remove ${like.text}`}
                  title="Remove"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-danger cursor-pointer md:size-8"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <div className="relative">
          <Plus className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
          <input
            id={id}
            type="text"
            value={text}
            maxLength={PLAN_LIMITS.text}
            enterKeyHint="done"
            autoComplete="off"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // While an input method is composing (Japanese, Chinese...), Enter picks a word.
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              add();
            }}
            onBlur={add}
            placeholder="Add something you'd like"
            className={`${planInput} h-11 pl-9 md:h-10`}
          />
        </div>
      )}
    </div>
  );
}
