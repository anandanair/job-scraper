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
    iconBg: string;
    iconColor: string;
  }
> = {
  indigo: {
    iconBg: "bg-primary-soft",
    iconColor: "text-primary-soft-foreground",
  },
  purple: {
    iconBg: "bg-purple-soft",
    iconColor: "text-purple-soft-foreground",
  },
  blue: {
    iconBg: "bg-blue-soft",
    iconColor: "text-blue-soft-foreground",
  },
  emerald: {
    iconBg: "bg-success-soft",
    iconColor: "text-success-soft-foreground",
  },
  amber: {
    iconBg: "bg-warning-soft",
    iconColor: "text-warning-soft-foreground",
  },
  rose: {
    iconBg: "bg-danger-soft",
    iconColor: "text-danger-soft-foreground",
  },
  teal: {
    iconBg: "bg-teal-soft",
    iconColor: "text-teal-soft-foreground",
  },
  sky: {
    iconBg: "bg-info-soft",
    iconColor: "text-info-soft-foreground",
  },
  slate: {
    iconBg: "bg-surface-raised/90",
    iconColor: "text-foreground-secondary",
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
      className={`@container/section bg-card rounded-2xl border shadow-xs overflow-hidden transition-colors ${
        isExpanded ? "border-border" : "border-border/70"
      } ${className}`}
    >
      <div
        onClick={collapsible ? handleToggle : undefined}
        className={`px-4 sm:px-5 py-3 flex items-center justify-between gap-3 ${
          isExpanded ? "border-b border-border/70" : ""
        } ${collapsible ? "cursor-pointer select-none hover:bg-muted/50 transition-colors group" : ""}`}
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
            className={`flex size-8 items-center justify-center rounded-full ${styles.iconBg} ${styles.iconColor} shrink-0`}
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
            <h2 className="text-sm font-semibold text-foreground truncate">
              {title}
            </h2>
          )}
          {badge && (
            <span className="hidden sm:inline-flex text-[11px] font-medium px-2 py-0.5 rounded-full bg-surface-raised text-muted-foreground shrink-0">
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
        <div className="p-4 sm:p-5 animate-fadeIn">{children}</div>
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
    "w-full px-3.5 py-2 text-sm border border-input rounded-xl bg-card text-foreground placeholder:text-subtle-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-ring/25 transition-all";

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-medium text-muted-foreground mb-1.5"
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
      type="button"
      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-border-strong bg-card px-3.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-primary-border hover:bg-primary-soft/40 hover:text-primary-soft-foreground cursor-pointer"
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
    <div className="p-4 sm:p-5 border border-border/70 rounded-2xl bg-card relative">
      <RemoveItemButton onClick={onRemove} />
      <div className="pr-8">{children}</div>
    </div>
  );
}
