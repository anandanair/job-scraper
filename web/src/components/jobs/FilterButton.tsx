"use client";

import { Filter, ChevronDown, Check, X } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

interface FilterOption {
  value: string;
  label: string;
}

const PROVIDER_OPTIONS: FilterOption[] = [
  { value: "all", label: "All sources" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "careers_future", label: "MyCareersFuture" },
  { value: "greenhouse", label: "Greenhouse" },
  { value: "lever", label: "Lever" },
  { value: "ashby", label: "Ashby" },
  { value: "remote_ok", label: "RemoteOK" },
  { value: "imported", label: "Added by you" },
];

const WORKPLACE_OPTIONS: FilterOption[] = [
  { value: "all", label: "Anywhere" },
  { value: "remote", label: "100% Remote" },
  { value: "hybrid", label: "Hybrid" },
  { value: "onsite", label: "On-site" },
];

const INTEREST_OPTIONS: FilterOption[] = [
  { value: "all", label: "Any" },
  { value: "true", label: "Interested" },
  { value: "false", label: "Not for me" },
  { value: "null", label: "Not marked yet" },
];

const APPLICATION_STATUS_OPTIONS: FilterOption[] = [
  { value: "all", label: "Any stage" },
  { value: "applied", label: "Applied" },
  { value: "interviewing", label: "Interviewing" },
  { value: "offer", label: "Offer" }, // Matched to SQL function
  { value: "rejected", label: "Rejected" },
];

interface FilterButtonProps {
  disabled?: boolean;
  className?: string;
  providerOptions?: boolean;
  interestOptions?: boolean;
  scoreOptions?: boolean;
  applicationStatusOptions?: boolean; // New prop
}

export default function FilterButton({
  disabled = false,
  className = "",
  providerOptions = true,
  interestOptions = true,
  scoreOptions = true,
  applicationStatusOptions = false, // New prop with default false
}: FilterButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState("all");
  const [selectedInterest, setSelectedInterest] = useState("all");
  const [selectedApplicationStatus, setSelectedApplicationStatus] =
    useState("all"); // New state
  const [minScore, setMinScore] = useState<string>("0");
  const [maxScore, setMaxScore] = useState<string>("100");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const searchParams = useSearchParams();

  // Initialize filters from URL params
  useEffect(() => {
    const provider = searchParams.get("provider") || "all";
    setSelectedProvider(provider);

    const interest = searchParams.get("interest") || "all";
    setSelectedInterest(interest);

    const status = searchParams.get("applicationStatus") || "all"; // New: Initialize from URL
    setSelectedApplicationStatus(status);

    const urlMinScore = searchParams.get("minScore");
    setMinScore(urlMinScore || "0");

    const urlMaxScore = searchParams.get("maxScore");
    setMaxScore(urlMaxScore || "100");
  }, [searchParams]);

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

  const handleApplyFilters = () => {
    const params = new URLSearchParams(searchParams.toString());

    // Provider filter
    if (selectedProvider === "all") {
      params.delete("provider");
    } else {
      params.set("provider", selectedProvider);
    }

    // Interest filter
    if (selectedInterest === "all") {
      params.delete("interest");
    } else {
      params.set("interest", selectedInterest);
    }

    // Application Status filter (New)
    if (selectedApplicationStatus === "all") {
      params.delete("applicationStatus");
    } else {
      params.set("applicationStatus", selectedApplicationStatus);
    }

    // Score filter: "Any" (0–100) means no score filter at all.
    const min = Math.max(0, Math.min(100, parseInt(minScore) || 0));
    const max = Math.max(0, Math.min(100, parseInt(maxScore) || 100));
    if (min <= 0 && max >= 100) {
      params.delete("minScore");
      params.delete("maxScore");
    } else {
      params.set("minScore", String(min));
      params.set("maxScore", String(max));
    }

    // Reset to page 1 when filtering
    params.delete("page");

    const newUrl = params.toString()
      ? `?${params.toString()}`
      : window.location.pathname;
    router.push(newUrl);
    setIsOpen(false);
  };

  const handleClearFilters = () => {
    setSelectedProvider("all");
    setSelectedInterest("all");
    setSelectedApplicationStatus("all"); // New: Reset application status
    setMinScore("0");
    setMaxScore("100");

    const params = new URLSearchParams(searchParams.toString());
    params.delete("provider");
    params.delete("interest");
    params.delete("applicationStatus"); // New: Clear application status from params
    params.delete("minScore");
    params.delete("maxScore");
    params.delete("page");

    const newUrl = params.toString()
      ? `?${params.toString()}`
      : window.location.pathname;
    router.push(newUrl);
    setIsOpen(false);
  };

  const handleProviderSelect = (providerValue: string) => {
    setSelectedProvider(providerValue);
  };

  const handleInterestSelect = (interestValue: string) => {
    setSelectedInterest(interestValue);
  };

  const handleApplicationStatusSelect = (statusValue: string) => {
    // New handler
    setSelectedApplicationStatus(statusValue);
  };

  const getDropdownStyles = () => {
    if (!buttonRef.current) return {};

    const buttonRect = buttonRef.current.getBoundingClientRect();
    const isMobile = window.innerWidth < 640; // sm breakpoint
    const isTablet = window.innerWidth < 1024; // lg breakpoint

    if (isMobile) {
      // Mobile: Full width modal-style
      return {
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        width: "calc(100vw - 32px)",
        maxWidth: "400px",
        maxHeight: "80vh",
      };
    } else if (isTablet) {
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

  const currentMinScore = searchParams.get("minScore");
  const currentMaxScore = searchParams.get("maxScore");
  const currentProvider = searchParams.get("provider");
  const currentInterest = searchParams.get("interest");
  const currentApplicationStatus = searchParams.get("applicationStatus"); // New

  const hasActiveProviderFilter = currentProvider && currentProvider !== "all";
  const hasActiveInterestFilter = currentInterest && currentInterest !== "all";
  const hasActiveApplicationStatusFilter =
    currentApplicationStatus && currentApplicationStatus !== "all"; // New
  const hasActiveScoreFilter =
    Boolean(currentMinScore) || Boolean(currentMaxScore && currentMaxScore !== "100");

  const isActive =
    hasActiveProviderFilter ||
    hasActiveScoreFilter ||
    hasActiveInterestFilter ||
    hasActiveApplicationStatusFilter; // New

  // Determine button text
  let buttonText = "Filter";
  const activeFilterParts = [];
  if (hasActiveProviderFilter) {
    const providerOption = PROVIDER_OPTIONS.find(
      (opt) => opt.value === currentProvider
    );
    activeFilterParts.push(providerOption ? providerOption.label : "Provider");
  }
  if (hasActiveInterestFilter) {
    const interestOption = INTEREST_OPTIONS.find(
      (opt) => opt.value === currentInterest
    );
    activeFilterParts.push(interestOption ? interestOption.label : "Interest");
  }
  if (hasActiveApplicationStatusFilter) {
    // New
    const statusOption = APPLICATION_STATUS_OPTIONS.find(
      (opt) => opt.value === currentApplicationStatus
    );
    activeFilterParts.push(statusOption ? statusOption.label : "App. Status");
  }
  if (hasActiveScoreFilter) {
    activeFilterParts.push(
      `Score: ${currentMinScore || "Any"}-${currentMaxScore || "Any"}`
    );
  }

  if (activeFilterParts.length > 0) {
    buttonText = activeFilterParts.join(" & ");
    if (buttonText.length > 20) {
      buttonText = `${activeFilterParts.length} Filters Active`;
    }
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        disabled={disabled}
        className={`inline-flex h-9 items-center gap-1.5 px-3.5 text-xs sm:text-sm font-semibold rounded-full border transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50 disabled:cursor-not-allowed ${
          isActive
            ? "bg-primary-soft border-primary/50 text-primary-soft-foreground shadow-xs"
            : "bg-card border-border/70 text-foreground-secondary hover:bg-surface-raised"
        } ${className}`}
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
            className="fixed inset-0 z-40 bg-black/20 sm:bg-transparent"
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
                    onClick={handleClearFilters}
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
                maxHeight:
                  window.innerWidth < 640
                    ? "60vh"
                    : buttonRef.current
                    ? `${
                        window.innerHeight -
                        buttonRef.current.getBoundingClientRect().bottom -
                        140
                      }px`
                    : "50vh",
              }}
            >
              {/* Provider Filter Section */}
              {providerOptions && (
                <div className="px-4 py-3.5 sm:px-5 border-b border-border/70">
                  <h4 className="mb-2 text-xs font-semibold text-foreground-secondary">
                    Where it's from
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {PROVIDER_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        onClick={() => handleProviderSelect(option.value)}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          selectedProvider === option.value
                            ? "bg-primary-soft text-primary-soft-foreground border border-primary-border font-semibold"
                            : "border border-border/70 text-foreground-secondary hover:bg-surface-raised"
                        }`}
                      >
                        <span>{option.label}</span>
                        {selectedProvider === option.value && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Interest Filter Section */}
              {interestOptions && (
                <div className="px-4 py-3.5 sm:px-5 border-b border-border/70">
                  <h4 className="mb-2 text-xs font-semibold text-foreground-secondary">
                    Your interest
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {INTEREST_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        onClick={() => handleInterestSelect(option.value)}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          selectedInterest === option.value
                            ? "bg-primary-soft text-primary-soft-foreground border border-primary-border font-semibold"
                            : "border border-border/70 text-foreground-secondary hover:bg-surface-raised"
                        }`}
                      >
                        <span>{option.label}</span>
                        {selectedInterest === option.value && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Application Status Filter Section (New) */}
              {applicationStatusOptions && (
                <div className="px-4 py-3.5 sm:px-5 border-b border-border/70">
                  <h4 className="mb-2 text-xs font-semibold text-foreground-secondary">
                    Application stage
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {APPLICATION_STATUS_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        onClick={() =>
                          handleApplicationStatusSelect(option.value)
                        }
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          selectedApplicationStatus === option.value
                            ? "bg-primary-soft text-primary-soft-foreground border border-primary-border font-semibold"
                            : "border border-border/70 text-foreground-secondary hover:bg-surface-raised"
                        }`}
                      >
                        <span>{option.label}</span>
                        {selectedApplicationStatus === option.value && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Score Filter Section */}
              {scoreOptions && (
                <div className="px-4 py-3.5 sm:px-5">
                  <h4 className="mb-2 text-xs font-semibold text-foreground-secondary">
                    Match score
                  </h4>
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: "Any", min: "0" },
                        { label: "50% or more", min: "50" },
                        { label: "70% or more", min: "70" },
                        { label: "85% or more", min: "85" },
                      ].map((preset) => {
                        const active = minScore === preset.min && (maxScore === "100" || maxScore === "");
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setMinScore(preset.min);
                              setMaxScore("100");
                            }}
                            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                              active
                                ? "bg-primary-soft text-primary-soft-foreground border border-primary-border font-semibold"
                                : "border border-border/70 text-foreground-secondary hover:bg-surface-raised"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-1">
                          From
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={minScore}
                          onChange={(e) => setMinScore(e.target.value)}
                          className="w-full rounded-full border border-input bg-card px-3 py-1.5 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/25 sm:text-sm"
                          placeholder="0"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-1">
                          To
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={maxScore}
                          onChange={(e) => setMaxScore(e.target.value)}
                          className="w-full rounded-full border border-input bg-card px-3 py-1.5 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/25 sm:text-sm"
                          placeholder="100"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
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
                  onClick={handleApplyFilters}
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
