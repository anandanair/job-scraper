"use client";

import { Check, Copy } from "lucide-react";

/** One click-to-copy row: label, value, copy icon (turns into a tick once copied). */
export function CopyRow({
  label,
  value,
  copied,
  ticked = false,
  onCopy,
}: {
  label: string;
  value: string;
  /** Just copied: says so for a moment. */
  copied: boolean;
  /** Copied earlier: keeps a tick beside the value. */
  ticked?: boolean;
  onCopy: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onCopy}
      title={`Copy ${label.toLowerCase()}`}
      className={`group flex w-full items-center gap-3 px-3 py-2.5 max-md:min-h-13 text-left transition-colors cursor-pointer ${
        copied ? "bg-success-soft" : "bg-card hover:bg-muted/60"
      }`}
    >
      <span className="w-20 shrink-0 text-[11px] max-md:text-xs font-semibold text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 truncate text-xs max-md:text-sm font-medium text-foreground">
        {copied ? "Copied!" : value}
      </span>
      {copied || ticked ? (
        <Check aria-label="Copied" className="size-3.5 max-md:size-5 shrink-0 text-success" />
      ) : (
        <Copy className="size-3.5 max-md:size-5 shrink-0 text-subtle-foreground transition-colors group-hover:text-primary" />
      )}
    </button>
  );
}

export { copyToClipboard } from "@/lib/clipboard";
