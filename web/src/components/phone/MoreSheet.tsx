"use client";

import Link from "next/link";
import { useAppTheme } from "@/lib/theme/appearance-client";
import { BarChart3, ChevronRight, FileText, Settings, Sparkles, Target, type LucideIcon } from "lucide-react";
import { AppDialog, AppDialogBody, AppDialogHeader } from "@/components/ui/app-dialog";
import { THEME_OPTIONS, useHydrated } from "@/components/ThemeToggle";

const ROWS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/settings?tab=plan", label: "Search plan", icon: Target },
  { href: "/resume-studio", label: "Resume", icon: FileText },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/whats-new", label: "What's new", icon: Sparkles },
];

/** Phones: everything that isn't on the bottom bar. */
export default function MoreSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { theme, setTheme } = useAppTheme();
  const hydrated = useHydrated();

  return (
    <AppDialog open={open} onOpenChange={onOpenChange} size="sm" className="md:hidden">
      <AppDialogHeader title="More" />
      <AppDialogBody className="p-3">
        <ul>
          {ROWS.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                onClick={() => onOpenChange(false)}
                className="flex min-h-13 items-center gap-3.5 rounded-xl px-3 text-base font-medium text-foreground active:bg-muted"
              >
                <Icon className="size-5 text-muted-foreground" aria-hidden />
                {label}
                <ChevronRight className="ml-auto size-4 text-subtle-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-1 rounded-full border border-border/70 bg-muted/70 p-1" role="group" aria-label="Theme">
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
            const active = hydrated && theme === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setTheme(value)}
                aria-pressed={active}
                className={`flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-semibold ${
                  active ? "bg-card text-foreground shadow-sm ring-1 ring-border/60" : "text-muted-foreground"
                }`}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </button>
            );
          })}
        </div>
      </AppDialogBody>
    </AppDialog>
  );
}
