"use client";

import { Filter, ChevronDown } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import FilterFields from "./FilterFields";
import { useJobFilters } from "./useJobFilters";

/** Filters for the Jobs list in a dropdown (phones use FilterSheet). */
export default function FilterButton() {
  const [isOpen, setIsOpen] = useState(false);
  const { draft, change, activeLabels, apply, reset } = useJobFilters();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleResize = () => {
      if (isOpen) {
        // Force re-render on resize to recalculate position
        setIsOpen(false);
        setTimeout(() => setIsOpen(true), 0);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("resize", handleResize);
    };
  }, [isOpen]);

  const getDropdownStyles = () => {
    if (!buttonRef.current) return {};

    const buttonRect = buttonRef.current.getBoundingClientRect();
    const isTablet = window.innerWidth < 1024; // lg breakpoint

    if (isTablet) {
      // Tablet: Positioned near button but responsive
      return {
        top: buttonRect.bottom + 8,
        right: window.innerWidth - buttonRect.right,
        width: "360px",
        maxHeight: `${window.innerHeight - buttonRect.bottom - 20}px`,
      };
    } else {
      // Desktop: Wider dropdown with grid layout
      return {
        top: buttonRect.bottom + 8,
        right: window.innerWidth - buttonRect.right,
        width: "480px",
        maxHeight: `${window.innerHeight - buttonRect.bottom - 20}px`,
      };
    }
  };

  const isActive = activeLabels.length > 0;
  let buttonText = isActive ? activeLabels.join(" & ") : "Filter";
  if (buttonText.length > 20) buttonText = `${activeLabels.length} Filters Active`;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`inline-flex h-9 items-center gap-1.5 px-3.5 text-xs sm:text-sm font-semibold rounded-full border transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${
          isActive
            ? "bg-primary-soft border-primary/50 text-primary-soft-foreground shadow-xs"
            : "bg-card border-border/70 text-foreground-secondary hover:bg-surface-raised"
        }`}
      >
        <Filter className={`h-3.5 w-3.5 ${isActive ? "text-primary" : "text-muted-foreground"}`} />
        <span>{buttonText}</span>
        {isActive && <div className="w-1.5 h-1.5 bg-primary rounded-full"></div>}
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          } ${isActive ? "text-primary" : "text-subtle-foreground"}`}
        />
      </button>

      {/* Dropdown Menu - Responsive positioning */}
      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />

          {/* Responsive dropdown */}
          <div
            ref={dropdownRef}
            className="fixed z-50 overflow-hidden rounded-2xl border border-border bg-popover shadow-xl"
            style={getDropdownStyles()}
          >
            {/* Header */}
            <div className="px-4 sm:px-5 py-3 border-b border-border/70 flex-shrink-0">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-foreground">Filters</h3>
                {isActive && (
                  <button
                    onClick={() => {
                      reset();
                      setIsOpen(false);
                    }}
                    className="text-xs font-semibold text-primary hover:text-primary-soft-foreground transition-colors cursor-pointer"
                  >
                    Reset all
                  </button>
                )}
              </div>
            </div>

            <div
              className="flex-1 overflow-y-auto"
              style={{
                maxHeight: buttonRef.current
                  ? `${window.innerHeight - buttonRef.current.getBoundingClientRect().bottom - 140}px`
                  : "50vh",
              }}
            >
              <FilterFields filters={draft} onChange={change} />
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-5 py-3 border-t border-border/70 flex-shrink-0">
              <div className="flex gap-2">
                <button
                  onClick={() => setIsOpen(false)}
                  className="flex-1 h-9 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    apply();
                    setIsOpen(false);
                  }}
                  className="flex-1 h-9 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 cursor-pointer"
                >
                  Show jobs
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
