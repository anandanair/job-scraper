"use client";

import { useEffect, useRef, useState } from "react";
import { StickyNote, Check, X, Pencil } from "lucide-react";

export default function NotesEditor({
  jobId,
  initialNotes,
  onSave,
}: {
  jobId: string;
  initialNotes: string;
  onSave: (jobId: string, notes: string) => Promise<void>;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(initialNotes);
  const [isSaving, setIsSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setValue(initialNotes);
  }, [initialNotes]);

  useEffect(() => {
    if (isEditing) textareaRef.current?.focus();
  }, [isEditing]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSave(jobId, value.trim());
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  if (isEditing) {
    return (
      <div className="rounded-xl border border-primary-border bg-primary-soft/40 p-3">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Track contacts, interview feedback, salary discussions, next steps..."
          className="w-full resize-none rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground-secondary placeholder-subtle-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
        <div className="mt-2 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setValue(initialNotes);
              setIsEditing(false);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
          >
            <Check className="h-3.5 w-3.5" />
            {isSaving ? "Saving..." : "Save note"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setIsEditing(true)}
      className="group flex w-full items-start gap-2 rounded-xl border border-dashed border-border bg-muted/50 px-3 py-2.5 text-left transition-colors hover:border-primary/50 hover:bg-primary-soft/40"
    >
      <StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-subtle-foreground group-hover:text-primary" />
      {initialNotes ? (
        <span className="line-clamp-2 text-sm text-muted-foreground">{initialNotes}</span>
      ) : (
        <span className="text-sm text-subtle-foreground group-hover:text-primary">
          Add a note — contacts, feedback, next steps...
        </span>
      )}
      <Pencil className="ml-auto h-3.5 w-3.5 shrink-0 text-subtle-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
}
