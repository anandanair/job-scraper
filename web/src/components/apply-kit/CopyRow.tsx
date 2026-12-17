"use client";

import { Check, Copy } from "lucide-react";

/** One click-to-copy row: label, value, copy icon (turns into a tick once copied). */
export function CopyRow({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onCopy}
      title={`Copy ${label.toLowerCase()}`}
      className={`group flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors cursor-pointer ${
        copied ? "bg-success-soft" : "bg-card hover:bg-muted/60"
      }`}
    >
      <span className="w-20 shrink-0 text-[11px] font-semibold text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
        {copied ? "Copied!" : value}
      </span>
      {copied ? (
        <Check className="size-3.5 shrink-0 text-success" />
      ) : (
        <Copy className="size-3.5 shrink-0 text-subtle-foreground transition-colors group-hover:text-primary" />
      )}
    </button>
  );
}

/** Copies text to the clipboard; returns false when the browser blocks it. */
export async function copyToClipboard(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}
