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
    leftBorder: "border-l-[4px] border-l-indigo-600",
    expandedBorder: "border-indigo-300",
    expandedRing: "ring-2 ring-indigo-50/80",
    chevronBg: "bg-indigo-100/80",
    chevronColor: "text-indigo-700",
    metaBadge: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
  },
  purple: {
    leftBorder: "border-l-[4px] border-l-purple-600",
    expandedBorder: "border-purple-300",
    expandedRing: "ring-2 ring-purple-50/80",
    chevronBg: "bg-purple-100/80",
    chevronColor: "text-purple-700",
    metaBadge: "bg-purple-50 text-purple-700 border-purple-200/90",
  },
  blue: {
    leftBorder: "border-l-[4px] border-l-blue-600",
    expandedBorder: "border-blue-300",
    expandedRing: "ring-2 ring-blue-50/80",
    chevronBg: "bg-blue-100/80",
    chevronColor: "text-blue-700",
    metaBadge: "bg-blue-50 text-blue-700 border-blue-200/90",
  },
  rose: {
    leftBorder: "border-l-[4px] border-l-rose-500",
    expandedBorder: "border-rose-300",
    expandedRing: "ring-2 ring-rose-50/80",
    chevronBg: "bg-rose-100/80",
    chevronColor: "text-rose-700",
    metaBadge: "bg-rose-50 text-rose-700 border-rose-200/90",
  },
  teal: {
    leftBorder: "border-l-[4px] border-l-teal-600",
    expandedBorder: "border-teal-300",
    expandedRing: "ring-2 ring-teal-50/80",
    chevronBg: "bg-teal-100/80",
    chevronColor: "text-teal-700",
    metaBadge: "bg-teal-50 text-teal-700 border-teal-200/90",
  },
  slate: {
    leftBorder: "border-l-[4px] border-l-slate-500",
    expandedBorder: "border-slate-300",
    expandedRing: "ring-2 ring-slate-100/80",
    chevronBg: "bg-slate-200/80",
    chevronColor: "text-slate-700",
    metaBadge: "bg-slate-100 text-slate-700 border-slate-200",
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
          ? "border-dashed border-slate-300 bg-slate-50/70 opacity-70"
          : isExpanded
            ? `${accents.expandedBorder} ${accents.expandedRing} bg-white shadow-md`
            : "border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-xs"
      }`}
    >
      {/* Header Bar */}
      <div
        className={`px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 select-none transition-colors ${
          isExpanded
            ? "bg-slate-50/90 border-b border-slate-100"
            : "bg-white hover:bg-slate-50/70"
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
                : "text-slate-400 group-hover:text-slate-800 bg-slate-100 group-hover:bg-slate-200/70"
            }`}
          >
            {isExpanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
          </span>

          <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span
              className={`text-sm sm:text-base font-bold truncate ${
                isHidden
                  ? "line-through text-slate-500"
                  : isExpanded
                    ? "text-slate-900"
                    : "text-slate-800"
              }`}
            >
              {displayTitle}
            </span>
            {isPinned && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                <Pin size={10} /> Pinned
              </span>
            )}
            {isHidden && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">
                Hidden from PDF
              </span>
            )}
            {subtitle && (
              <span className="text-xs sm:text-sm text-slate-500 font-medium truncate">
                &bull; {subtitle}
              </span>
            )}
            {dateBadge && (
              <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-slate-100/90 text-slate-700 border border-slate-200/90 shadow-2xs">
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
              <span className="hidden md:inline-flex text-xs text-slate-400 font-normal">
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
                  ? "text-amber-600 bg-amber-50 hover:bg-amber-100"
                  : "text-slate-400 hover:text-amber-600 hover:bg-amber-50/70"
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
                  ? "text-slate-500 bg-slate-200/70 hover:bg-slate-200"
                  : "text-slate-400 hover:text-blue-600 hover:bg-blue-50"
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
              className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors rounded-lg cursor-pointer"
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
              className="p-1.5 text-slate-400 hover:text-slate-800 disabled:opacity-20 transition-colors rounded-lg hover:bg-slate-100 cursor-pointer"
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
              className="p-1.5 text-slate-400 hover:text-slate-800 disabled:opacity-20 transition-colors rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <ArrowDown size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={onRemove}
            title="Delete entry"
            className="p-1.5 text-slate-400 hover:text-red-600 transition-colors rounded-lg hover:bg-red-50 ml-0.5 cursor-pointer"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {/* Expanded Content with Generous Breathing Room */}
      {isExpanded && (
        <div className="p-4 sm:p-6 space-y-5 bg-white animate-fadeIn">
          {children}
        </div>
      )}
    </div>
  );
}
