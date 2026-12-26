"use client";

import { useId } from "react";
import { Sparkles, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { segmentItem, segmentTrack } from "@/components/shared/surfaces";
import { PLAN_LIMITS, type DirectionPriority, type PlanDirection } from "@/lib/plan/types";
import { cleanTerms } from "@/lib/plan/validate";
import { ListField, planInput } from "./fields";

const PRIORITIES: { id: DirectionPriority; label: string }[] = [
  { id: "main", label: "Main goal" },
  { id: "fine", label: "Fine for now" },
];

/** One kind of work to look for, with the words that find it. */
export function DirectionCard({
  direction,
  onChange,
  onRemove,
}: {
  direction: PlanDirection;
  onChange: (direction: PlanDirection) => void;
  onRemove: () => void;
}) {
  const nameId = useId();
  const update = (changes: Partial<PlanDirection>) => onChange({ ...direction, ...changes });
  const { name, enabled, priority, reason, terms } = direction;

  return (
    <li className={`rounded-2xl border p-4 transition-colors ${enabled ? "border-border bg-card" : "border-dashed border-border bg-muted/30"}`}>
      <div className="flex items-center gap-3">
        <Checkbox
          checked={enabled}
          onCheckedChange={(on) => update({ enabled: on })}
          aria-label={enabled ? `Stop looking for ${name || "this work"}` : `Look for ${name || "this work"}`}
        />
        <label htmlFor={nameId} className="sr-only">
          Kind of work
        </label>
        <input
          id={nameId}
          type="text"
          value={name}
          maxLength={80}
          autoComplete="off"
          autoFocus={!name && terms.length === 0}
          onChange={(e) => update({ name: e.target.value })}
          placeholder="Kind of work, like “Nursing”"
          className={`${planInput} h-10 min-w-0 flex-1 border-transparent bg-transparent px-2 font-semibold hover:border-input`}
        />
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${name || "this kind of work"}`}
          title="Remove"
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-danger cursor-pointer md:size-8"
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>

      {!enabled && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
          {reason && <Sparkles className="mt-px size-3.5 shrink-0 text-primary" aria-hidden />}
          <span>{reason ? `A suggestion, switched off for now. ${reason}` : "Switched off. Tick it to look for these jobs."}</span>
        </p>
      )}

      <div className="mt-3 space-y-3">
        <div className={segmentTrack} role="group" aria-label="How much you want this">
          {PRIORITIES.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={priority === p.id}
              onClick={() => update({ priority: p.id })}
              className={`${segmentItem(priority === p.id)} max-md:h-9 max-md:px-4 max-md:text-sm`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <ListField
          label="Search words"
          hint={
            terms.length > 1
              ? "The first one is searched every time, the others take turns. Press a word to put it first."
              : "Job titles as employers write them."
          }
          items={terms}
          onChange={(items) => update({ terms: cleanTerms(items) })}
          onMakeFirst={(item) => update({ terms: [item, ...terms.filter((t) => t !== item)] })}
          placeholder="Add a job title and press Enter"
          limit={PLAN_LIMITS.termsPerDirection}
          maxLength={PLAN_LIMITS.term}
          tone="primary"
        />
      </div>
    </li>
  );
}
