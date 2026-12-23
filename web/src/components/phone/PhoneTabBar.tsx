"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Briefcase, CheckSquare, Home, MoreHorizontal, type LucideIcon } from "lucide-react";
import { NavBadge } from "@/components/Navbar";
import { NEEDS_ACTION_EVENT } from "@/lib/habit-events";
import { activePhoneTab, isPhoneFullScreen, isSetupPath, type PhoneTab } from "@/lib/phone-nav";
import MoreSheet from "./MoreSheet";

const LINKS: { id: PhoneTab; href: string; label: string; icon: LucideIcon }[] = [
  { id: "home", href: "/", label: "Home", icon: Home },
  { id: "jobs", href: "/jobs", label: "Jobs", icon: Briefcase },
  { id: "applied", href: "/jobs/applied", label: "Applied", icon: CheckSquare },
];

const itemClass = (active: boolean) =>
  `relative flex h-14 flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40 ${
    active ? "text-primary" : "text-muted-foreground"
  }`;

/** Phones: the main navigation, at the bottom of the screen. */
export default function PhoneTabBar() {
  const pathname = usePathname();
  const [needsAction, setNeedsAction] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);

  // The navbar loads the count and shares it (and Applied keeps it up to date).
  useEffect(() => {
    const onNeedsAction = (e: Event) => setNeedsAction((e as CustomEvent<number>).detail);
    window.addEventListener(NEEDS_ACTION_EVENT, onNeedsAction);
    return () => window.removeEventListener(NEEDS_ACTION_EVENT, onNeedsAction);
  }, []);

  if (isSetupPath(pathname) || isPhoneFullScreen(pathname)) return null;
  const tab = activePhoneTab(pathname);

  return (
    <>
      <nav
        aria-label="Main"
        className="flex shrink-0 border-t border-border/70 bg-background pb-(--safe-bottom) md:hidden"
      >
        {LINKS.map(({ id, href, label, icon: Icon }) => (
          <Link key={id} href={href} aria-current={tab === id ? "page" : undefined} className={itemClass(tab === id)}>
            <span className="relative">
              <Icon className="size-[22px]" aria-hidden />
              {id === "applied" && needsAction > 0 && (
                <span className="absolute -right-3 -top-1.5 flex">
                  <NavBadge count={needsAction} />
                </span>
              )}
            </span>
            {label}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className={itemClass(tab === "more")}
        >
          <MoreHorizontal className="size-[22px]" aria-hidden />
          More
        </button>
      </nav>
      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} />
    </>
  );
}
