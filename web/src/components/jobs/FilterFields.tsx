"use client";

import { usePathname } from "next/navigation";
import { Check } from "lucide-react";
import { INTEREST_OPTIONS, PROVIDER_OPTIONS, type FilterOption, type JobFilters } from "./useJobFilters";

const SCORE_OPTIONS: FilterOption[] = [
  { value: "0", label: "Any" },
  { value: "50", label: "50% or more" },
  { value: "70", label: "70% or more" },
  { value: "85", label: "85% or more" },
];

const scoreInput =
  "w-full rounded-full border border-input bg-card px-3 py-1.5 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/25 sm:text-sm";

/** The filter choices, shared by the computer's dropdown and the phone's sheet. */
export default function FilterFields({
  filters,
  onChange,
}: {
  filters: JobFilters;
  onChange: (part: Partial<JobFilters>) => void;
}) {
  // Everything in Interested has a thumbs up already.
  const allLiked = usePathname() === "/jobs/interested";
  return (
    <div className="divide-y divide-border/70">
      <Choices title="Where it's from" options={PROVIDER_OPTIONS} value={filters.provider} onPick={(provider) => onChange({ provider })} />
      {!allLiked && (
        <Choices title="Your answer" options={INTEREST_OPTIONS} value={filters.interest === "false" ? "false" : "all"} onPick={(interest) => onChange({ interest })} />
      )}
      <Choices
        title="Match score"
        options={SCORE_OPTIONS}
        value={filters.maxScore === "100" || filters.maxScore === "" ? filters.minScore : null}
        onPick={(minScore) => onChange({ minScore, maxScore: "100" })}
      >
        {/* On phones the choices above are enough. */}
        <div className="mt-3 grid grid-cols-2 gap-3 max-md:hidden">
          <label className="block text-xs font-semibold text-muted-foreground">
            <span className="mb-1 block">From</span>
            <input
              type="number"
              min="0"
              max="100"
              value={filters.minScore}
              onChange={(e) => onChange({ minScore: e.target.value })}
              className={scoreInput}
              placeholder="0"
            />
          </label>
          <label className="block text-xs font-semibold text-muted-foreground">
            <span className="mb-1 block">To</span>
            <input
              type="number"
              min="0"
              max="100"
              value={filters.maxScore}
              onChange={(e) => onChange({ maxScore: e.target.value })}
              className={scoreInput}
              placeholder="100"
            />
          </label>
        </div>
      </Choices>
    </div>
  );
}

function Choices({
  title,
  options,
  value,
  onPick,
  children,
}: {
  title: string;
  options: FilterOption[];
  value: string | null;
  onPick: (value: string) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="px-4 py-3.5 sm:px-5" role="group" aria-label={title}>
      <h4 className="mb-2 text-xs font-semibold text-foreground-secondary max-md:text-sm">{title}</h4>
      <div className="flex flex-wrap gap-1.5 max-md:gap-2">
        {options.map((option) => {
          const picked = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={picked}
              onClick={() => onPick(option.value)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs transition-colors cursor-pointer max-md:h-11 max-md:px-4 max-md:text-sm ${
                picked
                  ? "border-primary-border bg-primary-soft font-semibold text-primary-soft-foreground"
                  : "border-border/70 font-medium text-foreground-secondary hover:bg-surface-raised"
              }`}
            >
              {option.label}
              {picked && <Check className="size-3.5 shrink-0 text-primary" aria-hidden />}
            </button>
          );
        })}
      </div>
      {children}
    </div>
  );
}
