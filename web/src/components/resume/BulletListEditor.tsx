"use client";

import React, { useState, useRef, useEffect } from "react";
import { copyToClipboard } from "@/lib/clipboard";
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ClipboardCopy,
  AlignLeft,
  List,
  Sparkles,
  Check,
} from "lucide-react";

export interface BulletListEditorProps {
  bullets: string[];
  onChange: (bullets: string[]) => void;
  label?: string;
  placeholder?: string;
  helperText?: string;
  idealCountRange?: string; // e.g. "3-6 bullets recommended"
}

export function BulletListEditor({
  bullets = [],
  onChange,
  label = "Key Achievements & Responsibilities",
  placeholder = "Accomplished [X], as measured by [Y], by doing [Z] (e.g., Automated incident escalation pipeline reducing P1 triage by 45%)...",
  helperText,
  idealCountRange = "3–6 bullets recommended",
}: BulletListEditorProps) {
  // Mode: "list" (interactive individual rows) vs "raw" (one large freeform multi-line textarea)
  const [mode, setMode] = useState<"list" | "raw">("list");
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [copiedNotification, setCopiedNotification] = useState(false);

  // Raw text state for "raw" mode
  const [rawText, setRawText] = useState("");
  const [isTypingRaw, setIsTypingRaw] = useState(false);

  const inputRefs = useRef<(HTMLTextAreaElement | null)[]>([]);

  // Normalize to string array
  const safeBullets =
    Array.isArray(bullets) && bullets.length > 0 ? bullets : [""];

  // Sync rawText when bullets change externally (unless user is actively typing in raw mode)
  useEffect(() => {
    if (!isTypingRaw) {
      const formatted = safeBullets
        .filter((b) => b.trim() !== "")
        .map((b) => `• ${b.trim()}`)
        .join("\n");
      setRawText(formatted);
    }
  }, [bullets, isTypingRaw]);

  // Adjust textarea heights automatically on mount/render
  useEffect(() => {
    if (mode === "list") {
      inputRefs.current.forEach((el) => {
        if (el) {
          el.style.height = "auto";
          el.style.height = `${Math.max(el.scrollHeight, 38)}px`;
        }
      });
    }
  }, [safeBullets, mode]);

  const handleUpdate = (index: number, value: string) => {
    const updated = [...safeBullets];
    updated[index] = value;
    onChange(updated);
  };

  const handleRemove = (index: number) => {
    if (safeBullets.length === 1) {
      onChange([""]);
      return;
    }
    const updated = safeBullets.filter((_, i) => i !== index);
    onChange(updated);
    setTimeout(() => {
      const prevIdx = Math.max(0, index - 1);
      inputRefs.current[prevIdx]?.focus();
    }, 50);
  };

  const handleBulletBlur = (index: number) => {
    const updated = [...safeBullets];
    const cleaned =
      updated[index]?.trim().replace(/^[\s•*–—◦▪‣⁃+\-]+/g, "").trim() || "";
    if (cleaned !== updated[index]) {
      updated[index] = cleaned;
      onChange(updated);
    }
  };

  const handleMove = (index: number, direction: "up" | "down") => {
    if (
      (direction === "up" && index === 0) ||
      (direction === "down" && index === safeBullets.length - 1)
    ) {
      return;
    }
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    const updated = [...safeBullets];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    onChange(updated);
    setTimeout(() => {
      inputRefs.current[targetIndex]?.focus();
    }, 50);
  };

  const handleAddBullet = (insertAfterIndex?: number) => {
    const targetIdx =
      typeof insertAfterIndex === "number"
        ? insertAfterIndex + 1
        : safeBullets.length;

    const updated = [...safeBullets];
    updated.splice(targetIdx, 0, "");
    onChange(updated);

    setTimeout(() => {
      inputRefs.current[targetIdx]?.focus();
    }, 50);
  };

  // Keyboard navigation: Enter to add bullet, Backspace on empty to delete
  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    index: number
  ) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleAddBullet(index);
    } else if (
      e.key === "Backspace" &&
      safeBullets[index].trim() === "" &&
      safeBullets.length > 1
    ) {
      e.preventDefault();
      handleRemove(index);
    }
  };

  // Smart multiline paste on a single bullet textarea
  const handlePasteOnBullet = (
    e: React.ClipboardEvent<HTMLTextAreaElement>,
    index: number
  ) => {
    const pasted = e.clipboardData.getData("text");
    if (pasted.includes("\n")) {
      e.preventDefault();
      const lines = pasted
        .split("\n")
        .map((l) => l.trim().replace(/^[\s•*–—◦▪‣⁃+\-]+/g, "").trim())
        .filter(Boolean);

      if (lines.length > 0) {
        const updated = [...safeBullets];
        updated.splice(index, 1, ...lines);
        onChange(updated);
      }
    }
  };

  const handleApplyBulkPaste = () => {
    if (!bulkText.trim()) {
      setShowBulkPaste(false);
      return;
    }
    const lines = bulkText
      .split("\n")
      .map((l) => l.trim().replace(/^[\s•*–—◦▪‣⁃+\-]+/g, "").trim())
      .filter(Boolean);

    if (lines.length > 0) {
      const existingClean = safeBullets.filter((b) => b.trim() !== "");
      onChange([...existingClean, ...lines]);
    }
    setBulkText("");
    setShowBulkPaste(false);
  };

  // Handle Raw Text updates
  const handleRawChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const text = e.target.value;
    setRawText(text);
    setIsTypingRaw(true);

    const lines = text
      .split("\n")
      .map((l) => l.trim().replace(/^[\s•*–—◦▪‣⁃+\-]+/g, "").trim())
      .filter(Boolean);

    onChange(lines.length > 0 ? lines : [""]);
  };

  const handleRawBlur = () => {
    setIsTypingRaw(false);
  };

  const cleanEmptyBullets = () => {
    const cleaned = safeBullets.filter((b) => b.trim() !== "");
    onChange(cleaned.length > 0 ? cleaned : [""]);
  };

  const copyAllBullets = () => {
    const text = safeBullets
      .filter((b) => b.trim() !== "")
      .map((b) => `• ${b.trim()}`)
      .join("\n");
    void copyToClipboard(text).then((ok) => {
      if (!ok) return;
      setCopiedNotification(true);
      setTimeout(() => setCopiedNotification(false), 2000);
    });
  };

  const nonEmptyCount = safeBullets.filter((b) => b.trim() !== "").length;

  return (
    <div className="space-y-2.5">
      {/* Header with Title, Mode Switcher & Tools */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-foreground-secondary">
            {label}
          </label>
          <span
            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border transition-all ${
              nonEmptyCount > 0
                ? "bg-primary-soft text-primary-soft-foreground border-primary-border"
                : "bg-surface-raised text-muted-foreground border-border"
            }`}
          >
            {nonEmptyCount} {nonEmptyCount === 1 ? "bullet" : "bullets"}
          </span>
        </div>

        {/* Right Tools: Mode Switcher & Batch Paste */}
        <div className="flex items-center gap-1.5">
          {/* Mode Switcher */}
          <div className="flex items-center rounded-full border border-border/70 bg-muted/70 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setMode("list");
                setIsTypingRaw(false);
              }}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full font-medium transition-all cursor-pointer ${
                mode === "list"
                  ? "bg-card text-foreground shadow-sm ring-1 ring-border/60 font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Interactive list mode with keyboard shortcuts"
            >
              <List size={12} />
              <span>List View</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const formatted = safeBullets
                  .filter((b) => b.trim() !== "")
                  .map((b) => `• ${b.trim()}`)
                  .join("\n");
                setRawText(formatted);
                setMode("raw");
              }}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full font-medium transition-all cursor-pointer ${
                mode === "raw"
                  ? "bg-card text-foreground shadow-sm ring-1 ring-border/60 font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Spacious freeform textarea for rapid writing & pasting"
            >
              <AlignLeft size={12} />
              <span>Freeform Text</span>
            </button>
          </div>

          {/* Batch Paste Drawer Toggle */}
          {mode === "list" && (
            <button
              type="button"
              onClick={() => setShowBulkPaste(!showBulkPaste)}
              className="inline-flex items-center gap-1 text-[11px] text-primary hover:text-primary-soft-foreground font-medium py-1 px-2.5 rounded-full hover:bg-primary-soft transition-colors border border-primary-border"
            >
              <ClipboardCopy size={12} />
              <span>{showBulkPaste ? "Close Paste" : "Batch Paste"}</span>
            </button>
          )}

          {/* Copy All */}
          <button
            type="button"
            onClick={copyAllBullets}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground-secondary font-medium py-1 px-2.5 rounded-full hover:bg-surface-raised transition-colors"
            title="Copy all bullets to clipboard"
          >
            {copiedNotification ? (
              <>
                <Check size={12} className="text-success" />
                <span className="text-success">Copied!</span>
              </>
            ) : (
              <>
                <ClipboardCopy size={12} />
                <span className="hidden md:inline">Copy All</span>
              </>
            )}
          </button>
        </div>
      </div>

      {helperText && <p className="text-xs text-muted-foreground">{helperText}</p>}

      {/* Batch Paste Drawer */}
      {showBulkPaste && mode === "list" && (
        <div className="p-3.5 bg-primary-soft/40 border border-primary-border/70 rounded-xl space-y-2.5 animate-fadeIn">
          <div className="flex items-center justify-between">
            <p className="text-xs text-primary-soft-foreground font-semibold flex items-center gap-1.5">
              <ClipboardCopy size={14} className="text-primary" />
              Batch Paste
            </p>
            <span className="text-[11px] text-primary-soft-foreground">
              One bullet per line
            </span>
          </div>
          <textarea
            rows={4}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={`• Supported semiconductor manufacturing applications with 99.9% uptime\n• Promoted to Shift Lead within 1 year, coordinating incident triage\n• Automated licensing workflows using PowerShell and REST APIs`}
            className="w-full px-3 py-2 text-xs border border-primary-border rounded-lg bg-card text-foreground-secondary placeholder:text-subtle-foreground focus:outline-none focus:ring-2 focus:ring-ring/25"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setBulkText("");
                setShowBulkPaste(false);
              }}
              className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground-secondary font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApplyBulkPaste}
              className="px-3.5 py-1.5 text-xs font-semibold bg-primary text-primary-foreground rounded-full hover:bg-primary/90 shadow-xs transition-colors"
            >
              Insert All Bullets
            </button>
          </div>
        </div>
      )}

      {/* MODE 1: STRUCTURED LIST VIEW */}
      {mode === "list" && (
        <div className="border border-border/90 rounded-xl bg-card shadow-xs overflow-hidden">
          <div className="divide-y divide-border">
            {safeBullets.map((bullet, idx) => (
              <div
                key={idx}
                className="group relative flex items-start gap-2.5 px-3 py-2 hover:bg-muted/80 focus-within:bg-primary-soft/30 transition-colors"
              >
                {/* Bullet Dot */}
                <span className="w-5 shrink-0 text-center text-sm font-bold text-subtle-foreground pt-1 select-none group-focus-within:text-primary transition-colors">
                  •
                </span>

                {/* Auto-growing Textarea */}
                <textarea
                  ref={(el) => {
                    inputRefs.current[idx] = el;
                  }}
                  rows={1}
                  value={bullet}
                  onChange={(e) => {
                    handleUpdate(idx, e.target.value);
                    e.target.style.height = "auto";
                    e.target.style.height = `${Math.max(
                      e.target.scrollHeight,
                      36
                    )}px`;
                  }}
                  onKeyDown={(e) => handleKeyDown(e, idx)}
                  onPaste={(e) => handlePasteOnBullet(e, idx)}
                  onBlur={() => handleBulletBlur(idx)}
                  placeholder={placeholder}
                  className="flex-1 text-xs sm:text-sm text-foreground-secondary bg-transparent placeholder:text-subtle-foreground outline-none resize-none py-1 leading-relaxed border-none focus:ring-0 min-h-[36px]"
                />

                {/* Subtle Hover Action Controls */}
                <div className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity flex items-center gap-0.5 pt-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleMove(idx, "up")}
                    disabled={idx === 0}
                    title="Move bullet up"
                    className="p-1 text-subtle-foreground hover:text-foreground-secondary disabled:opacity-20 transition-colors rounded hover:bg-border/70"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(idx, "down")}
                    disabled={idx === safeBullets.length - 1}
                    title="Move bullet down"
                    className="p-1 text-subtle-foreground hover:text-foreground-secondary disabled:opacity-20 transition-colors rounded hover:bg-border/70"
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(idx)}
                    title="Remove bullet"
                    className="p-1 text-subtle-foreground hover:text-danger transition-colors rounded hover:bg-danger-soft ml-0.5"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Bottom Interactive Bar */}
          <div className="px-3.5 py-2.5 bg-muted/80 border-t border-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAddBullet()}
                className="inline-flex items-center gap-1.5 font-semibold text-primary hover:text-primary-soft-foreground py-1 px-2.5 rounded-full hover:bg-primary-soft transition-colors"
              >
                <Plus size={14} /> Add Bullet
              </button>
              {safeBullets.some((b) => b.trim() === "") &&
                safeBullets.length > 1 && (
                  <button
                    type="button"
                    onClick={cleanEmptyBullets}
                    className="text-[11px] text-subtle-foreground hover:text-muted-foreground py-1 px-2 rounded hover:bg-border/60 transition-colors"
                  >
                    Clean Empty
                  </button>
                )}
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: FREEFORM TEXTAREA (Multi-line Markdown style) */}
      {mode === "raw" && (
        <div className="space-y-2 animate-fadeIn">
          <div className="p-2 bg-surface-raised rounded-lg border border-border text-xs text-muted-foreground flex items-center justify-between">
            <span>One bullet per line</span>
            <button
              type="button"
              onClick={() => {
                setMode("list");
                setIsTypingRaw(false);
              }}
              className="text-xs font-semibold text-primary hover:text-primary-soft-foreground shrink-0 ml-2 cursor-pointer"
            >
              Done &rarr; List View
            </button>
          </div>
          <textarea
            rows={Math.max(6, Math.min(16, safeBullets.length + 2))}
            value={rawText}
            onChange={handleRawChange}
            onBlur={handleRawBlur}
            placeholder={`• Supported 24/7 semiconductor manufacturing applications, maintaining 99.9% uptime\n• Promoted to Shift Lead within 1 year, coordinating incident triage\n• Automated licensing workflows using PowerShell and REST APIs`}
            className="w-full px-4 py-3 text-xs sm:text-sm font-sans border border-border-strong rounded-xl bg-card text-foreground-secondary placeholder:text-subtle-foreground focus:outline-none focus:ring-2 focus:ring-ring/25 focus:border-primary leading-relaxed transition-all shadow-xs"
          />
        </div>
      )}
    </div>
  );
}
