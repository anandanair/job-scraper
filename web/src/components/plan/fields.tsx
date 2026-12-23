"use client";

import { useId, useState, type ReactNode } from "react";
import { Check, Plus, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";

/** 16px on phones, so iOS doesn't zoom in when a field gets focus. */
export const planInput =
  "w-full rounded-xl border border-input bg-muted/40 px-3.5 text-base text-foreground placeholder:text-subtle-foreground focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring/30 md:text-sm";

export function FieldLabel({ htmlFor, id, children, hint }: { htmlFor?: string; id?: string; children: ReactNode; hint?: ReactNode }) {
  const Label = htmlFor ? "label" : "p";
  return (
    <div>
      <Label id={id} htmlFor={htmlFor} className="text-sm font-semibold text-foreground">
        {children}
      </Label>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Several of a few fixed choices, as chips. Nothing chosen means anything goes. */
export function ChoiceChips<T extends string>({
  label,
  hint,
  options,
  labels,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  options: readonly T[];
  labels: Record<T, string>;
  value: T[];
  onChange: (value: T[]) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-2" role="group" aria-labelledby={id}>
      <FieldLabel id={id} hint={hint}>
        {label}
      </FieldLabel>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(options.filter((x) => (x === o ? !on : value.includes(x))))}
              className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:h-8 md:px-3.5 md:text-xs md:font-semibold ${
                on
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-muted text-foreground-secondary hover:bg-surface-raised"
              }`}
            >
              {on && <Check className="size-3.5" aria-hidden />}
              {labels[o]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A list of short texts: type one and press Enter. What's typed is also added on leaving the field. */
export function ListField({
  label,
  hint,
  items,
  onChange,
  placeholder,
  limit = 20,
  maxLength = 120,
  tone = "neutral",
  onMakeFirst,
}: {
  label: string;
  hint?: ReactNode;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
  limit?: number;
  maxLength?: number;
  tone?: "neutral" | "primary" | "danger";
  /** Shown as pressing an item that isn't first. */
  onMakeFirst?: (item: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const full = items.length >= limit;

  const add = () => {
    const value = text.replace(/\s+/g, " ").trim();
    setText("");
    if (!value || full || items.some((i) => i.toLowerCase() === value.toLowerCase())) return;
    onChange([...items, value]);
  };

  const chip = {
    neutral: "border-border bg-muted text-foreground-secondary",
    primary: "border-primary-border bg-primary-soft text-primary-soft-foreground",
    danger: "border-danger-border bg-danger-soft text-danger-soft-foreground",
  }[tone];

  return (
    <div className="space-y-2">
      <FieldLabel htmlFor={id} hint={hint}>
        {label}
      </FieldLabel>
      {items.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {items.map((item, index) => (
            <li key={item} className={`inline-flex min-h-9 max-w-full items-center rounded-2xl border pl-3 pr-1 text-sm md:min-h-8 ${chip}`}>
              {onMakeFirst && index > 0 ? (
                <button
                  type="button"
                  onClick={() => onMakeFirst(item)}
                  title="Search this one first"
                  aria-label={`${item}. Search this one first`}
                  className="min-w-0 break-words py-1 text-left hover:underline cursor-pointer"
                >
                  {item}
                </button>
              ) : (
                <span className={`min-w-0 break-words py-1 ${onMakeFirst ? "font-semibold" : ""}`}>{item}</span>
              )}
              <button
                type="button"
                onClick={() => onChange(items.filter((i) => i !== item))}
                aria-label={`Remove ${item}`}
                className="ml-1 flex size-8 shrink-0 items-center justify-center rounded-full opacity-70 hover:bg-foreground/10 hover:opacity-100 cursor-pointer md:size-6"
              >
                <X className="size-3.5" aria-hidden />
              </button>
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
            maxLength={maxLength}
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
            placeholder={placeholder}
            className={`${planInput} h-11 pl-9 md:h-10`}
          />
        </div>
      )}
    </div>
  );
}

/** An on/off choice with a line saying what it does. */
export function ToggleRow({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: ReactNode;
}) {
  return (
    <label
      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
        checked ? "border-primary-border bg-primary-soft/40" : "border-border/80 hover:bg-muted/50"
      }`}
    >
      <Checkbox checked={checked} onCheckedChange={(on) => onChange(on)} />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}
