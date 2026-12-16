"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  Briefcase,
  Home,
  Star,
  Zap,
  CheckSquare,
  Menu,
  X,
  Sparkles,
  Settings,
  Flame,
  BarChart3,
} from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";

export default function Navbar() {
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const [isScrolled, setIsScrolled] = useState<boolean>(false);
  const [searchMode, setSearchMode] = useState<"get_hired_fast" | "dream_hunter">("get_hired_fast");
  const pathname = usePathname();

  const isSetup = pathname === "/setup" || pathname.startsWith("/setup/");

  // Fetch active search mode
  useEffect(() => {
    if (isSetup) return;
    let isMounted = true;
    fetch("/api/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data?.settings?.job_search_mode) {
          setSearchMode(data.settings.job_search_mode);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [isSetup, pathname]);

  // Handle scroll effect for navbar backdrop
  useEffect(() => {
    if (isSetup) return;
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, [isSetup]);

  // Close mobile menu when clicking outside
  useEffect(() => {
    if (isSetup) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (isMenuOpen && !target.closest(".mobile-menu-container")) {
        setIsMenuOpen(false);
      }
    };

    if (isMenuOpen) {
      document.addEventListener("click", handleClickOutside);
    }
    return () => document.removeEventListener("click", handleClickOutside);
  }, [isMenuOpen, isSetup]);

  // Hide Navbar completely during setup
  if (isSetup) {
    return null;
  }

  const navItems = [
    { href: "/", icon: <Home size={18} />, text: "Home" },
    { href: "/jobs/new", icon: <Briefcase size={18} />, text: "Jobs" },
    { href: "/jobs/applied", icon: <CheckSquare size={18} />, text: "Applied" },
    { href: "/analytics", icon: <BarChart3 size={18} />, text: "Analytics" },
    { href: "/resume-studio", icon: <Sparkles size={18} />, text: "Resume Studio" },
    { href: "/settings", icon: <Settings size={18} />, text: "Settings" },
  ];

  const isItemActive = (href: string) => {
    if (href === "/jobs/new") {
      return (
        (pathname.startsWith("/jobs") && !pathname.startsWith("/jobs/applied")) ||
        pathname === "/jobs"
      );
    }
    if (href === "/jobs/applied") {
      return pathname.startsWith("/jobs/applied");
    }
    if (href === "/analytics") {
      return pathname.startsWith("/analytics");
    }
    if (href === "/resume-studio") {
      return (
        pathname.startsWith("/resume-studio") ||
        pathname === "/profile" ||
        pathname === "/resume-style"
      );
    }
    if (href === "/settings") {
      return pathname.startsWith("/settings");
    }
    return pathname === href;
  };

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
          isScrolled
            ? "bg-card/95 backdrop-blur-md border-b border-border/80"
            : "bg-card border-b border-border"
        }`}
      >
        <div className="container mx-auto px-4 max-w-7xl">
          <nav className="flex justify-between items-center h-16">
            {/* Minimalist Logo */}
            <Link
              href="/"
              className="flex items-center gap-2 group"
              onClick={() => setIsMenuOpen(false)}
            >
              <Image
                src="/web-app-manifest-192x192.png"
                alt="JobTrack logo"
                width={32}
                height={32}
                priority
                unoptimized
                className="h-8 w-8 transition-transform group-hover:scale-105"
              />
              <span className="text-lg font-semibold text-foreground">
                JobTrack
              </span>
            </Link>

            {/* Desktop Navigation */}
            <div className="hidden md:flex items-center space-x-2">
              <div className="flex items-center space-x-1">
                {navItems.map((item) => (
                  <NavItem
                    key={item.href}
                    href={item.href}
                    icon={item.icon}
                    text={item.text}
                    isActive={isItemActive(item.href)}
                  />
                ))}
              </div>

              {/* Strategy Mode Pill */}
              <Link
                href="/settings?tab=dream"
                title={
                  searchMode === "dream_hunter"
                    ? "Operating in Dream Hunter Mode (Dual-Scoring ATS + Dream Checklist). Click to adjust."
                    : "Operating in Get Hired Fast Mode (Pure ATS Qualification). Click to adjust."
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                  searchMode === "dream_hunter"
                    ? "bg-warning-soft text-warning-soft-foreground border-warning-border hover:bg-warning/12"
                    : "bg-success-soft text-success-soft-foreground border-success-border hover:bg-success/12"
                }`}
              >
                {searchMode === "dream_hunter" ? (
                  <>
                    <Flame className="w-3 h-3 text-warning" />
                    <span>Dream Hunter</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-3 h-3 text-success" />
                    <span>Fast Hire</span>
                  </>
                )}
              </Link>

              <ThemeToggle />
            </div>

            {/* Mobile: theme switcher + menu button */}
            <div className="flex items-center gap-1 md:hidden">
            <ThemeToggle />
            <button
              onClick={(e) => {
                e.stopPropagation();
                setIsMenuOpen(!isMenuOpen);
              }}
              className="md:hidden p-2 rounded-lg hover:bg-surface-raised transition-colors focus:outline-none focus:ring-2 focus:ring-border mobile-menu-container"
              aria-label="Toggle menu"
            >
              {isMenuOpen ? (
                <X className="h-5 w-5 text-foreground-secondary" />
              ) : (
                <Menu className="h-5 w-5 text-foreground-secondary" />
              )}
            </button>
            </div>
          </nav>
        </div>
      </header>

      {/* Mobile Navigation Overlay */}
      {isMenuOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden bg-black/10 backdrop-blur-sm"
          onClick={() => setIsMenuOpen(false)}
        />
      )}

      {/* Mobile Navigation Menu */}
      <div
        className={`md:hidden fixed top-16 left-0 right-0 z-50 mobile-menu-container transform transition-all duration-200 ease-out ${
          isMenuOpen
            ? "translate-y-0 opacity-100"
            : "-translate-y-2 opacity-0 pointer-events-none"
        }`}
      >
        <div className="mx-4 mt-2 bg-card rounded-xl shadow-lg border border-border">
          <div className="py-2">
            {navItems.map((item) => (
              <MobileNavItem
                key={item.href}
                href={item.href}
                icon={item.icon}
                text={item.text}
                isActive={isItemActive(item.href)}
                onClick={() => setIsMenuOpen(false)}
              />
            ))}
            <div className="pt-2 mt-2 border-t border-border px-4 pb-1">
              <Link
                href="/settings?tab=dream"
                onClick={() => setIsMenuOpen(false)}
                className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold ${
                  searchMode === "dream_hunter"
                    ? "bg-warning-soft text-warning-soft-foreground border border-warning-border"
                    : "bg-success-soft text-success-soft-foreground border border-success-border"
                }`}
              >
                <div className="flex items-center gap-2">
                  {searchMode === "dream_hunter" ? (
                    <Flame className="w-4 h-4 text-warning" />
                  ) : (
                    <Zap className="w-4 h-4 text-success" />
                  )}
                  <span>Mode: {searchMode === "dream_hunter" ? "Dream Hunter" : "Get Hired Fast"}</span>
                </div>
                <span className="text-[10px] text-muted-foreground font-normal">Change &rarr;</span>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Spacer to prevent content from hiding behind fixed navbar */}
      <div className="h-16 flex-shrink-0" />
    </>
  );
}

interface NavItemProps {
  href: string;
  icon: React.ReactNode;
  text: string;
  isActive?: boolean;
  onClick?: () => void;
}

// Clean Desktop Navigation Item
function NavItem({ href, icon, text, isActive }: NavItemProps) {
  return (
    <Link
      href={href}
      className={`relative px-3 py-2 rounded-lg flex items-center text-sm font-medium transition-all duration-200 ${
        isActive
          ? "text-foreground bg-surface-raised"
          : "text-muted-foreground hover:text-foreground hover:bg-muted"
      }`}
    >
      <span className="mr-2">{icon}</span>
      <span>{text}</span>

      {/* Subtle active indicator */}
      {isActive && (
        <span className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-1 h-1 bg-inverse rounded-full" />
      )}
    </Link>
  );
}

// Clean Mobile Navigation Item
function MobileNavItem({ href, icon, text, isActive, onClick }: NavItemProps) {
  return (
    <Link
      href={href}
      className={`flex items-center px-4 py-3 mx-2 rounded-lg transition-colors ${
        isActive
          ? "text-foreground bg-muted"
          : "text-foreground-secondary hover:bg-muted"
      }`}
      onClick={onClick}
    >
      <span className="mr-3">{icon}</span>
      <span className="font-medium">{text}</span>
    </Link>
  );
}
