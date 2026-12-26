"use client";

import React from "react";
import { ChevronRight } from "lucide-react";

interface SettingsSectionHeaderProps {
  title: string;
  /** Only when the title and the cards below don't say it. */
  description?: string;
  action?: React.ReactNode;
}

export function SettingsSectionHeader({
  title,
  description,
  action,
}: SettingsSectionHeaderProps) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-foreground">{title}</h2>
        {description && <p className="text-sm text-muted-foreground mt-0.5">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

interface SettingsCardProps {
  children: React.ReactNode;
  className?: string;
}

export function SettingsCard({ children, className = "" }: SettingsCardProps) {
  return (
    <section
      className={`rounded-2xl border border-border bg-card p-5 shadow-xs ${className}`}
    >
      {children}
    </section>
  );
}

interface SettingsDisclosureProps {
  label: string;
  hint?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function SettingsDisclosure({
  label,
  hint,
  defaultOpen = false,
  children,
  className = "",
}: SettingsDisclosureProps) {
  return (
    <details
      open={defaultOpen || undefined}
      className={`group rounded-xl border border-border bg-muted/40 ${className}`}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-foreground-secondary select-none hover:text-foreground [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <ChevronRight className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-90" />
          <span>{label}</span>
        </span>
        {hint && (
          <span className="text-xs font-normal text-muted-foreground">{hint}</span>
        )}
      </summary>
      <div className="border-t border-border/80 px-4 py-4">{children}</div>
    </details>
  );
}
