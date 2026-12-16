"use client";

import React from "react";
import { Bot, Briefcase, Zap, GitFork, Terminal, Flame, Palette } from "lucide-react";

export type SettingsTabId = "ai" | "search" | "dream" | "automation" | "cloud" | "appearance" | "logs";

interface SettingsTabsProps {
  activeTab: SettingsTabId;
  onChangeTab: (tab: SettingsTabId) => void;
}

const TABS: { id: SettingsTabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "ai", label: "AI Engine & Models", icon: Bot },
  { id: "search", label: "Job Search Preferences", icon: Briefcase },
  { id: "dream", label: "Strategy & Dream Checklist", icon: Flame },
  { id: "automation", label: "Automation & Budget", icon: Zap },
  { id: "cloud", label: "Schedule & Automation", icon: GitFork },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "logs", label: "Execution Logs", icon: Terminal },
];

export function SettingsTabs({ activeTab, onChangeTab }: SettingsTabsProps) {
  return (
    <div className="mb-6 border-b border-border">
      <nav className="flex space-x-2 sm:space-x-4 overflow-x-auto pb-px" aria-label="Settings Tabs">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`flex items-center gap-2 py-3 px-3.5 sm:px-4 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all ${
                isActive
                  ? "border-primary text-primary-soft-foreground bg-primary-soft/50 rounded-t-xl"
                  : "border-transparent text-muted-foreground hover:text-foreground-secondary hover:border-border-strong"
              }`}
            >
              <Icon
                className={`w-4 h-4 ${
                  isActive ? "text-primary" : "text-subtle-foreground group-hover:text-muted-foreground"
                }`}
              />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
