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
    leftBorder: string;
    expandedBorder: string;
    expandedRing: string;
    chevronBg: string;
    chevronColor: string;
    metaBadge: string;
  }
> = {
  indigo: {
    leftBorder: "border-l-[4px] border-l-primary",
    expandedBorder: "border-primary/50",
    expandedRing: "ring-2 ring-primary-border/80",
    chevronBg: "bg-primary-soft/80",
    chevronColor: "text-primary-soft-foreground",
    metaBadge: "bg-primary-soft text-primary-soft-foreground border-primary-border/90",
  },
  purple: {
    leftBorder: "border-l-[4px] border-l-purple",
    expandedBorder: "border-purple/50",
    expandedRing: "ring-2 ring-purple-border/80",
    chevronBg: "bg-purple-soft/80",
    chevronColor: "text-purple-soft-foreground",
    metaBadge: "bg-purple-soft text-purple-soft-foreground border-purple-border/90",
  },
  blue: {
    leftBorder: "border-l-[4px] border-l-blue",
    expandedBorder: "border-blue/50",
    expandedRing: "ring-2 ring-blue-border/80",
    chevronBg: "bg-blue-soft/80",
    chevronColor: "text-blue-soft-foreground",
    metaBadge: "bg-blue-soft text-blue-soft-foreground border-blue-border/90",
  },
  rose: {
    leftBorder: "border-l-[4px] border-l-danger",
    expandedBorder: "border-danger/50",
    expandedRing: "ring-2 ring-danger-border/80",
    chevronBg: "bg-danger-soft/80",
    chevronColor: "text-danger-soft-foreground",
    metaBadge: "bg-danger-soft text-danger-soft-foreground border-danger-border/90",
  },
  teal: {
    leftBorder: "border-l-[4px] border-l-teal",
    expandedBorder: "border-teal/50",
    expandedRing: "ring-2 ring-teal-border/80",
    chevronBg: "bg-teal-soft/80",
    chevronColor: "text-teal-soft-foreground",
    metaBadge: "bg-teal-soft text-teal-soft-foreground border-teal-border/90",
  },
  slate: {
    leftBorder: "border-l-[4px] border-l-muted-foreground",
    expandedBorder: "border-border-strong",
    expandedRing: "ring-2 ring-border/80",
    chevronBg: "bg-border/80",
    chevronColor: "text-foreground-secondary",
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
      className={`rounded-2xl transition-all overflow-hidden border ${accents.leftBorder} ${
        isHidden
          ? "border-dashed border-border-strong bg-muted/70 opacity-70"
          : isExpanded
            ? `${accents.expandedBorder} ${accents.expandedRing} bg-card shadow-md`
            : "border-border/90 bg-card hover:border-border-strong hover:shadow-xs"
      }`}
    >
      {/* Header Bar */}
      <div
        className={`px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 select-none transition-colors ${
          isExpanded
            ? "bg-muted/90 border-b border-border"
            : "bg-card hover:bg-muted/70"
        }`}
      >
        <button
          type="button"
          onClick={handleToggle}
          className="flex-1 flex items-center gap-3 text-left min-w-0 group cursor-pointer"
        >
          <span
            className={`p-1.5 rounded-lg transition-colors ${
              isExpanded
                ? `${accents.chevronBg} ${accents.chevronColor}`
                : "text-subtle-foreground group-hover:text-foreground-secondary bg-surface-raised group-hover:bg-border/70"
            }`}
          >
            {isExpanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
          </span>

          <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span
              className={`text-sm sm:text-base font-bold truncate ${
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
              <span className="text-xs sm:text-sm text-muted-foreground font-medium truncate">
                &bull; {subtitle}
              </span>
            )}
            {dateBadge && (
              <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-surface-raised/90 text-foreground-secondary border border-border/90 shadow-2xs">
                {dateBadge}
              </span>
            )}
            {metaBadge && (
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border shadow-2xs ${accents.metaBadge}`}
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
        <div className="p-4 sm:p-6 space-y-5 bg-card animate-fadeIn">
          {children}
        </div>
      )}
    </div>
  );
}
