"use client";

import React from "react";
import Link from "next/link";
import {
  Target,
  Bot,
  CalendarClock,
  Palette,
  History,
  Sparkles,
  BookMarked,
  HardDrive,
  FlaskConical,
  Smartphone,
  type LucideIcon,
} from "lucide-react";

export type SettingsTabId =
  | "answers"
  | "ai"
  | "schedule"
  | "logs"
  | "data"
  | "phone"
  | "appearance"
  | "demo";

/** The tab shown when the address names none. */
export const DEFAULT_SETTINGS_TAB: SettingsTabId = "answers";

export function resolveSettingsTab(raw: string | null | undefined): SettingsTabId {
  switch (raw) {
    case "answers":
      return "answers";
    case "ai":
      return "ai";
    case "schedule":
    case "cloud":
    case "automation":
      return "schedule";
    case "logs":
      return "logs";
    case "data":
    case "backup":
      return "data";
    case "phone":
    case "mobile":
      return "phone";
    case "appearance":
      return "appearance";
    case "demo":
      return "demo";
    default:
      return DEFAULT_SETTINGS_TAB;
  }
}

interface SidebarGroup {
  label: string;
  items: {
    id: SettingsTabId;
    label: string;
    icon: LucideIcon;
  }[];
}

const SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    label: "Job Hunt",
    items: [
      { id: "answers", label: "Saved Answers", icon: BookMarked },
    ],
  },
  {
    label: "Automation",
    items: [
      { id: "ai", label: "AI Model", icon: Bot },
      { id: "schedule", label: "Schedule & Limits", icon: CalendarClock },
      { id: "logs", label: "Run History", icon: History },
    ],
  },
  {
    label: "App",
    items: [
      { id: "data", label: "Data", icon: HardDrive },
      { id: "phone", label: "Phone Access", icon: Smartphone },
      { id: "appearance", label: "Appearance", icon: Palette },
      { id: "demo", label: "Demo mode", icon: FlaskConical },
    ],
  },
];

const ALL_ITEMS = SIDEBAR_GROUPS.flatMap((g) => g.items);

interface SettingsSidebarProps {
  activeTab: SettingsTabId;
  onChangeTab: (tab: SettingsTabId) => void;
}

export function SettingsSidebar({ activeTab, onChangeTab }: SettingsSidebarProps) {
  return (
    <>
      {/* Mobile / tablet horizontal pill bar */}
      <nav
        aria-label="Settings sections"
        className="flex gap-1.5 overflow-x-auto pb-2 md:hidden"
      >
        <Link
          href="/plan"
          className="inline-flex shrink-0 items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Target className="size-3.5 text-subtle-foreground" />
          <span>Search plan</span>
        </Link>
        {ALL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeTab(item.id)}
              aria-current={active ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "border-primary-border bg-primary-soft text-primary-soft-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon className={`size-3.5 ${active ? "text-primary" : "text-subtle-foreground"}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
        <Link
          href="/whats-new"
          className="inline-flex shrink-0 items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Sparkles className="size-3.5 text-subtle-foreground" />
          <span>What&apos;s new</span>
        </Link>
      </nav>

      {/* Desktop fixed vertical sidebar */}
      <aside className="hidden w-56 shrink-0 md:block md:h-full md:overflow-y-auto md:pr-1 lg:w-60">
        <nav
          aria-label="Settings sections"
          className="space-y-5 pb-4"
        >
          {SIDEBAR_GROUPS.map((group) => (
            <div key={group.label} className="space-y-1">
              <p className="px-3 pb-1 text-xs font-semibold text-subtle-foreground">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.label === "Job Hunt" && (
                  <Link
                    href="/plan"
                    className="group flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground"
                  >
                    <Target className="size-4 shrink-0 text-subtle-foreground transition-colors group-hover:text-foreground-secondary" />
                    <span>Search plan</span>
                  </Link>
                )}
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onChangeTab(item.id)}
                      aria-current={active ? "page" : undefined}
                      className={`group flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                        active
                          ? "bg-primary-soft font-semibold text-primary-soft-foreground"
                          : "font-medium text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                      }`}
                    >
                      <Icon
                        className={`size-4 shrink-0 transition-colors ${
                          active
                            ? "text-primary"
                            : "text-subtle-foreground group-hover:text-foreground-secondary"
                        }`}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
                {group.label === "App" && (
                  <Link
                    href="/whats-new"
                    className="group flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground"
                  >
                    <Sparkles className="size-4 shrink-0 text-subtle-foreground transition-colors group-hover:text-foreground-secondary" />
                    <span>What&apos;s new</span>
                  </Link>
                )}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
