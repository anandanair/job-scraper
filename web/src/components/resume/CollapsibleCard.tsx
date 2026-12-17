"use client";

import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Trash2,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Pin,
  RotateCcw,
} from "lucide-react";

export type CardThemeColor =
  | "indigo"
  | "purple"
  | "blue"
  | "rose"
  | "teal"
  | "slate";

export interface CollapsibleCardProps {
  title: string;
  subtitle?: string | null;
  dateBadge?: string | null;
  metaBadge?: string | null;
  techBadges?: string[] | null;
  children: React.ReactNode;
  onRemove: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  defaultExpanded?: boolean;
  isExpanded?: boolean;
  onToggle?: () => void;
  themeColor?: CardThemeColor;
  isHidden?: boolean;
  onToggleHidden?: () => void;
  isPinned?: boolean;
  onTogglePin?: () => void;
  onResetToMaster?: () => void;
}

const THEME_ACCENTS: Record<
  CardThemeColor,
  {
    metaBadge: string;
  }
> = {
  indigo: {
    metaBadge: "bg-primary-soft text-primary-soft-foreground border-primary-border/90",
  },
  purple: {
    metaBadge: "bg-purple-soft text-purple-soft-foreground border-purple-border/90",
  },
  blue: {
    metaBadge: "bg-blue-soft text-blue-soft-foreground border-blue-border/90",
  },
  rose: {
    metaBadge: "bg-danger-soft text-danger-soft-foreground border-danger-border/90",
  },
  teal: {
    metaBadge: "bg-teal-soft text-teal-soft-foreground border-teal-border/90",
  },
  slate: {
    metaBadge: "bg-surface-raised text-foreground-secondary border-border",
  },
};

export function CollapsibleCard({
  title,
  subtitle,
  dateBadge,
  metaBadge,
  techBadges,
  children,
  onRemove,
  onMoveUp,
  onMoveDown,
  canMoveUp = false,
  canMoveDown = false,
  defaultExpanded = false,
  isExpanded: controlledExpanded,
  onToggle: controlledToggle,
  themeColor = "indigo",
  isHidden = false,
  onToggleHidden,
  isPinned = false,
  onTogglePin,
  onResetToMaster,
}: CollapsibleCardProps) {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);

  const isExpanded =
    typeof controlledExpanded === "boolean"
      ? controlledExpanded
      : internalExpanded;

  const handleToggle = () => {
    if (controlledToggle) {
      controlledToggle();
    } else {
      setInternalExpanded(!internalExpanded);
    }
  };

  const displayTitle = title?.trim() || "Untitled Entry";
  const accents = THEME_ACCENTS[themeColor] || THEME_ACCENTS.indigo;

  return (
    <div
      className={`rounded-xl transition-all overflow-hidden border ${
        isHidden
          ? "border-dashed border-border-strong bg-muted/70 opacity-70"
          : isExpanded
            ? "border-border-strong bg-card shadow-sm"
            : "border-border/70 bg-card hover:border-border-strong"
      }`}
    >
      {/* Header Bar */}
      <div
        className={`px-3 sm:px-4 py-2.5 flex items-center justify-between gap-3 select-none transition-colors ${
          isExpanded ? "bg-muted/50 border-b border-border/70" : "bg-card hover:bg-muted/50"
        }`}
      >
        <button
          type="button"
          onClick={handleToggle}
          className="flex-1 flex items-center gap-3 text-left min-w-0 group cursor-pointer"
        >
          <span
            className={`p-1 rounded-md transition-colors ${
              isExpanded
                ? "text-foreground-secondary bg-surface-raised"
                : "text-subtle-foreground group-hover:text-foreground-secondary group-hover:bg-surface-raised"
            }`}
          >
            {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </span>

          <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span
              className={`text-sm font-semibold truncate ${
                isHidden
                  ? "line-through text-muted-foreground"
                  : isExpanded
                    ? "text-foreground"
                    : "text-foreground-secondary"
              }`}
            >
              {displayTitle}
            </span>
            {isPinned && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-warning/12 text-warning-soft-foreground border border-warning-border">
                <Pin size={10} /> Pinned
              </span>
            )}
            {isHidden && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-border text-muted-foreground">
                Hidden from PDF
              </span>
            )}
            {subtitle && (
              <span className="text-xs sm:text-sm text-muted-foreground truncate">
                &bull; {subtitle}
              </span>
            )}
            {dateBadge && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-surface-raised text-muted-foreground tabular-nums">
                {dateBadge}
              </span>
            )}
            {metaBadge && (
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${accents.metaBadge}`}
              >
                {metaBadge}
              </span>
            )}
            {techBadges && techBadges.length > 0 && (
              <span className="hidden md:inline-flex text-xs text-subtle-foreground font-normal">
                ({techBadges.slice(0, 3).join(", ")}
                {techBadges.length > 3 ? ` +${techBadges.length - 3}` : ""})
              </span>
            )}
          </div>
        </button>

        {/* Action Controls */}
        <div className="flex items-center gap-1 shrink-0">
          {onTogglePin && (
            <button
              type="button"
              onClick={onTogglePin}
              title={
                isPinned
                  ? "Unpin from AI tailoring"
                  : "Pin item (guarantee inclusion in tailored resumes)"
              }
              className={`p-1.5 transition-colors rounded-lg cursor-pointer ${
                isPinned
                  ? "text-warning bg-warning-soft hover:bg-warning/12"
                  : "text-subtle-foreground hover:text-warning hover:bg-warning-soft/70"
              }`}
            >
              <Pin size={14} />
            </button>
          )}
          {onToggleHidden && (
            <button
              type="button"
              onClick={onToggleHidden}
              title={
                isHidden
                  ? "Include item in PDF & AI"
                  : "Hide item from PDF & AI without deleting"
              }
              className={`p-1.5 transition-colors rounded-lg cursor-pointer ${
                isHidden
                  ? "text-muted-foreground bg-border/70 hover:bg-border"
                  : "text-subtle-foreground hover:text-blue hover:bg-blue-soft"
              }`}
            >
              {isHidden ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          )}
          {onResetToMaster && (
            <button
              type="button"
              onClick={onResetToMaster}
              title="Reset this item back to Master Resume"
              className="p-1.5 text-subtle-foreground hover:text-primary hover:bg-primary-soft transition-colors rounded-lg cursor-pointer"
            >
              <RotateCcw size={14} />
            </button>
          )}
          {onMoveUp && (
            <button
              type="button"
              onClick={onMoveUp}
              disabled={!canMoveUp}
              title="Move item up"
              className="p-1.5 text-subtle-foreground hover:text-foreground-secondary disabled:opacity-20 transition-colors rounded-lg hover:bg-surface-raised cursor-pointer"
            >
              <ArrowUp size={15} />
            </button>
          )}
          {onMoveDown && (
            <button
              type="button"
              onClick={onMoveDown}
              disabled={!canMoveDown}
              title="Move item down"
              className="p-1.5 text-subtle-foreground hover:text-foreground-secondary disabled:opacity-20 transition-colors rounded-lg hover:bg-surface-raised cursor-pointer"
            >
              <ArrowDown size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={onRemove}
            title="Delete entry"
            className="p-1.5 text-subtle-foreground hover:text-danger transition-colors rounded-lg hover:bg-danger-soft ml-0.5 cursor-pointer"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {/* Expanded Content with Generous Breathing Room */}
      {isExpanded && (
        <div className="p-4 sm:p-5 space-y-4 bg-card animate-fadeIn">
          {children}
        </div>
      )}
    </div>
  );
}
