"use client";

import { useState } from "react";
import { CalendarPlus, ChevronDown, Loader2, UserRound } from "lucide-react";
import type { ApplicationStepType, Job, StepContact, StepFeeling } from "@/types";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
} from "@/components/ui/app-dialog";
import {
  FEELING_META,
  PICKABLE_STEP_TYPES,
  STEP_TYPE_META,
  formatDateTimeForInput,
} from "@/lib/applied-status";
import { sectionLabel, segmentItem, segmentTrack } from "@/components/shared/surfaces";

export interface NewStepInput {
  type: ApplicationStepType;
  at: string;
  feeling: StepFeeling | null;
  note: string;
  contact: StepContact | null;
}

type WhenPreset = "now" | "yesterday" | "tomorrow" | "custom";

const inputClass =
  "h-10 w-full rounded-xl border border-input bg-card px-3 text-sm text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30";

function presetDate(preset: Exclude<WhenPreset, "custom">, base: number): Date {
  const d = new Date(base);
  if (preset === "yesterday") d.setDate(d.getDate() - 1);
  if (preset === "tomorrow") {
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
  }
  return d;
}

/** Quick "what happened / what's planned" form for one application. */
export default function AddStepDialog({
  job,
  open,
  onOpenChange,
  onSave,
}: {
  job: Job | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (input: NewStepInput) => Promise<void>;
}) {
  // The dialog is keyed per job, so this is "when the dialog opened".
  const [openedAt] = useState(() => Date.now());
  const [type, setType] = useState<ApplicationStepType>("recruiter_call");
  const [when, setWhen] = useState<WhenPreset>("now");
  const [custom, setCustom] = useState(() => formatDateTimeForInput(new Date(openedAt).toISOString()));
  const [feeling, setFeeling] = useState<StepFeeling | null>(null);
  const [note, setNote] = useState("");
  const [showContact, setShowContact] = useState(false);
  const [contact, setContact] = useState<StepContact>({});
  const [saving, setSaving] = useState(false);

  const at = when === "custom" ? new Date(custom) : presetDate(when, openedAt);
  const isPlanned = at.getTime() > openedAt + 60_000;

  const reset = () => {
    setType("recruiter_call");
    setWhen("now");
    setCustom(formatDateTimeForInput(new Date(openedAt).toISOString()));
    setFeeling(null);
    setNote("");
    setShowContact(false);
    setContact({});
  };

  const save = async () => {
    if (Number.isNaN(at.getTime())) return;
    setSaving(true);
    try {
      const hasContact = Boolean(contact.name || contact.email || contact.url);
      await onSave({
        type,
        at: at.toISOString(),
        feeling: isPlanned ? null : feeling,
        note,
        contact: hasContact ? contact : null,
      });
      reset();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppDialog open={open} onOpenChange={onOpenChange} size="md" dismissible={!saving}>
      <AppDialogHeader
        icon={<CalendarPlus className="size-5" />}
        tone="brand"
        title="Add a step"
        description={job ? `${job.job_title} at ${job.company}` : undefined}
      />
      <AppDialogBody className="space-y-5">
        <section>
          <h4 className={`${sectionLabel} mb-2`}>What was it?</h4>
          <div className="flex flex-wrap gap-1.5">
            {PICKABLE_STEP_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                aria-pressed={type === t}
                className={`h-8 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  type === t
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border/70 bg-card text-foreground-secondary hover:bg-surface-raised"
                }`}
              >
                {STEP_TYPE_META[t].label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h4 className={`${sectionLabel} mb-2`}>When?</h4>
          <div className={`${segmentTrack} w-full`}>
            {(
              [
                { id: "now", label: "Today" },
                { id: "yesterday", label: "Yesterday" },
                { id: "tomorrow", label: "Tomorrow" },
                { id: "custom", label: "Pick date" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setWhen(p.id)}
                className={`${segmentItem(when === p.id)} flex-1 justify-center`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {when === "custom" && (
            <input
              type="datetime-local"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              className={`${inputClass} mt-2`}
              aria-label="Date and time"
            />
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            {isPlanned
              ? "This is coming up. We'll ask how it went afterwards."
              : "This already happened."}
          </p>
        </section>

        {!isPlanned && (
          <section>
            <h4 className={`${sectionLabel} mb-2`}>How did it go? (optional)</h4>
            <div className="flex gap-1.5">
              {(Object.keys(FEELING_META) as StepFeeling[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFeeling(feeling === f ? null : f)}
                  aria-pressed={feeling === f}
                  className={`inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                    feeling === f
                      ? "border-primary bg-primary-soft text-primary-soft-foreground"
                      : "border-border/70 bg-card text-foreground-secondary hover:bg-surface-raised"
                  }`}
                >
                  <span aria-hidden>{FEELING_META[f].emoji}</span>
                  {FEELING_META[f].label}
                </button>
              ))}
            </div>
          </section>
        )}

        <section>
          <h4 className={`${sectionLabel} mb-2`}>Note (optional)</h4>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            placeholder="What was discussed, next steps, anything to remember"
            className="w-full resize-none rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
        </section>

        <section>
          <button
            type="button"
            onClick={() => setShowContact((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
            aria-expanded={showContact}
          >
            <UserRound className="size-3.5" />
            Who was it with? (optional)
            <ChevronDown className={`size-3.5 transition-transform ${showContact ? "rotate-180" : ""}`} />
          </button>
          {showContact && (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                className={inputClass}
                placeholder="Name"
                value={contact.name ?? ""}
                onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))}
                aria-label="Contact name"
              />
              <input
                className={inputClass}
                placeholder="Email"
                type="email"
                value={contact.email ?? ""}
                onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))}
                aria-label="Contact email"
              />
              <input
                className={inputClass}
                placeholder="LinkedIn link"
                value={contact.url ?? ""}
                onChange={(e) => setContact((c) => ({ ...c, url: e.target.value }))}
                aria-label="Contact LinkedIn link"
              />
            </div>
          )}
        </section>
      </AppDialogBody>
      <AppDialogFooter>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          disabled={saving}
          className="inline-flex h-9 items-center rounded-full border border-border/70 bg-card px-4 text-sm font-semibold text-foreground-secondary hover:bg-surface-raised cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving || Number.isNaN(at.getTime())}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
        >
          {saving && <Loader2 className="size-4 animate-spin" />}
          {isPlanned ? "Add to calendar" : "Save step"}
        </button>
      </AppDialogFooter>
    </AppDialog>
  );
}
