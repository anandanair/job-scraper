"use client";

import { ChangeEvent, useState } from "react";
import {
  Plus,
  Trash2,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

// --- SectionCard ---

export type SectionColorTheme =
  | "indigo"
  | "purple"
  | "blue"
  | "emerald"
  | "amber"
  | "rose"
  | "teal"
  | "sky"
  | "slate";

const THEME_STYLES: Record<
  SectionColorTheme,
  {
    borderTop: string;
    iconBg: string;
    iconColor: string;
    headerBg: string;
  }
> = {
  indigo: {
    borderTop: "border-t-[3px] border-t-primary",
    iconBg: "bg-primary-soft/90",
    iconColor: "text-primary-soft-foreground",
    headerBg: "bg-gradient-to-r from-primary-soft/60 via-card to-card",
  },
  purple: {
    borderTop: "border-t-[3px] border-t-purple",
    iconBg: "bg-purple-soft/90",
    iconColor: "text-purple-soft-foreground",
    headerBg: "bg-gradient-to-r from-purple-soft/60 via-card to-card",
  },
  blue: {
    borderTop: "border-t-[3px] border-t-blue",
    iconBg: "bg-blue-soft/90",
    iconColor: "text-blue-soft-foreground",
    headerBg: "bg-gradient-to-r from-blue-soft/60 via-card to-card",
  },
  emerald: {
    borderTop: "border-t-[3px] border-t-success",
    iconBg: "bg-success-soft/90",
    iconColor: "text-success-soft-foreground",
    headerBg: "bg-gradient-to-r from-success-soft/60 via-card to-card",
  },
  amber: {
    borderTop: "border-t-[3px] border-t-warning",
    iconBg: "bg-warning-soft/90",
    iconColor: "text-warning-soft-foreground",
    headerBg: "bg-gradient-to-r from-warning-soft/60 via-card to-card",
  },
  rose: {
    borderTop: "border-t-[3px] border-t-danger",
    iconBg: "bg-danger-soft/90",
    iconColor: "text-danger-soft-foreground",
    headerBg: "bg-gradient-to-r from-danger-soft/60 via-card to-card",
  },
  teal: {
    borderTop: "border-t-[3px] border-t-teal",
    iconBg: "bg-teal-soft/90",
    iconColor: "text-teal-soft-foreground",
    headerBg: "bg-gradient-to-r from-teal-soft/60 via-card to-card",
  },
  sky: {
    borderTop: "border-t-[3px] border-t-info",
    iconBg: "bg-info-soft/90",
    iconColor: "text-info-soft-foreground",
    headerBg: "bg-gradient-to-r from-info-soft/60 via-card to-card",
  },
  slate: {
    borderTop: "border-t-[3px] border-t-muted-foreground",
    iconBg: "bg-surface-raised/90",
    iconColor: "text-foreground-secondary",
    headerBg: "bg-gradient-to-r from-muted/60 via-card to-card",
  },
};

export function SectionCard({
  icon,
  title,
  titleNode,
  action,
  headerControls,
  children,
  className = "",
  accentColor = "slate",
  collapsible = true,
  isExpanded: controlledExpanded,
  onToggle: controlledToggle,
  defaultExpanded = false,
  badge,
}: {
  icon: React.ReactNode;
  title: string;
  titleNode?: React.ReactNode;
  action?: React.ReactNode;
  headerControls?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  accentColor?: SectionColorTheme;
  collapsible?: boolean;
  isExpanded?: boolean;
  onToggle?: () => void;
  defaultExpanded?: boolean;
  badge?: React.ReactNode;
}) {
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

  const styles = THEME_STYLES[accentColor] || THEME_STYLES.slate;

  return (
    <section
      className={`bg-card rounded-2xl border border-border/90 shadow-xs overflow-hidden ${styles.borderTop} ${className}`}
    >
      <div
        onClick={collapsible ? handleToggle : undefined}
        className={`px-5 sm:px-6 py-3.5 flex items-center justify-between gap-3 ${
          styles.headerBg
        } ${isExpanded ? "border-b border-border" : ""} ${
          collapsible ? "cursor-pointer select-none hover:opacity-95 transition-all group" : ""
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {collapsible && (
            <span
              className={`p-1 rounded-md transition-colors ${
                isExpanded
                  ? "text-foreground-secondary bg-border/70"
                  : "text-subtle-foreground group-hover:text-foreground-secondary group-hover:bg-border/50"
              }`}
            >
              {isExpanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
            </span>
          )}
          <span
            className={`p-1.5 rounded-lg ${styles.iconBg} ${styles.iconColor} shrink-0 shadow-2xs`}
          >
            {icon}
          </span>
          {titleNode ? (
            <div
              onClick={(e) => e.stopPropagation()}
              className="min-w-0 flex-1 max-w-xs"
            >
              {titleNode}
            </div>
          ) : (
            <h2 className="text-sm sm:text-base font-bold text-foreground truncate">
              {title}
            </h2>
          )}
          {badge && (
            <span className="hidden sm:inline-flex text-xs font-semibold px-2.5 py-0.5 rounded-full bg-surface-raised text-muted-foreground border border-border shadow-2xs shrink-0">
              {badge}
            </span>
          )}
        </div>

        {(action || headerControls) && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 flex items-center gap-1.5 sm:gap-2"
          >
            {action}
            {headerControls}
          </div>
        )}
      </div>

      {(!collapsible || isExpanded) && (
        <div className="p-4 sm:p-6 animate-fadeIn">{children}</div>
      )}
    </section>
  );
}

// --- SkillTag ---

export function SkillTag({ skill }: { skill: string }) {
  return (
    <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-primary-soft text-primary-soft-foreground border border-primary-border transition-colors hover:bg-primary/12">
      {skill}
    </span>
  );
}

// --- TimelineItem ---

export function TimelineItem({
  title,
  subtitle,
  meta,
  description,
}: {
  title: string;
  subtitle?: string;
  meta?: string;
  description?: string | null;
}) {
  return (
    <div className="relative pl-6 pb-6 last:pb-0 group">
      <div className="absolute left-0 top-2 bottom-0 w-px bg-border group-last:hidden" />
      <div className="absolute left-[-3.5px] top-2 w-[8px] h-[8px] rounded-full bg-primary border-2 border-card shadow-sm" />
      <h3 className="text-sm font-semibold text-foreground-secondary leading-tight">
        {title}
      </h3>
      {subtitle && <p className="text-sm text-muted-foreground mt-0.5">{subtitle}</p>}
      {meta && (
        <p className="text-xs text-subtle-foreground mt-0.5 font-medium">{meta}</p>
      )}
      {description && (
        <div className="mt-2 text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
          {description}
        </div>
      )}
    </div>
  );
}

// --- FormField ---

export function FormField({
  label,
  id,
  value,
  onChange,
  type = "text",
  placeholder,
  rows,
}: {
  label: string;
  id: string;
  value: string;
  onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  type?: string;
  placeholder?: string;
  rows?: number;
}) {
  const baseClasses =
    "w-full px-3.5 py-2 text-xs sm:text-sm border border-border rounded-xl bg-card text-foreground-secondary placeholder:text-subtle-foreground focus:outline-none focus:border-blue focus:ring-2 focus:ring-blue-border transition-all shadow-2xs";

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-foreground-secondary mb-1.5 uppercase tracking-wide"
      >
        {label}
      </label>
      {rows ? (
        <textarea
          id={id}
          value={value}
          onChange={onChange}
          rows={rows}
          placeholder={placeholder}
          className={`${baseClasses} resize-y leading-relaxed`}
        />
      ) : (
        <input
          type={type}
          id={id}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className={baseClasses}
        />
      )}
    </div>
  );
}

// --- AddItemButton ---

export function AddItemButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-soft-foreground bg-blue-soft/80 border border-blue-border hover:bg-blue/12 hover:border-blue/50 rounded-xl transition-all shadow-2xs"
    >
      <Plus size={14} /> {label}
    </button>
  );
}

// --- RemoveItemButton ---

export function RemoveItemButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="absolute top-3.5 right-3.5 p-1 text-subtle-foreground hover:text-danger rounded-lg hover:bg-danger-soft transition-colors"
      title="Remove"
    >
      <Trash2 size={14} />
    </button>
  );
}

// --- ArrayItemCard ---

export function ArrayItemCard({
  children,
  onRemove,
}: {
  children: React.ReactNode;
  onRemove: () => void;
}) {
  return (
    <div className="p-4 sm:p-5 border border-border/90 rounded-2xl bg-card relative shadow-xs">
      <RemoveItemButton onClick={onRemove} />
      <div className="pr-8">{children}</div>
    </div>
  );
}
