"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { AppDialog, AppDialogBody, AppDialogFooter, AppDialogHeader } from "@/components/ui/app-dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import FilterFields from "@/components/jobs/FilterFields";
import ReportButton from "@/components/queue/ReportButton";
import RefreshButton from "@/components/jobs/RefreshButton";
import { useJobFilters } from "@/components/jobs/useJobFilters";
import { phonePrimary, phoneSecondary } from "@/components/phone/PhoneHeader";

const iconButton =
  "relative inline-flex size-11 items-center justify-center rounded-full text-foreground active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";
const activeDot = <span className="absolute right-2 top-2 size-2.5 rounded-full bg-primary ring-2 ring-background" />;

/** Phones: the top of the Jobs page. Search and filters open in sheets, so the list gets the room. */
export default function JobsPhoneHeader({ onAddJob }: { onAddJob: () => void }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const query = searchParams.get("query") ?? "";
  const [open, setOpen] = useState<"search" | "filters" | null>(null);
  const filters = useJobFilters();
  const close = () => setOpen(null);

  const search = (text: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (text.trim()) params.set("query", text.trim());
    else params.delete("query");
    params.delete("page");
    const next = params.toString();
    router.push(next ? `?${next}` : window.location.pathname);
    close();
  };

  return (
    <div className="md:hidden">
      <div className="flex min-h-11 items-center justify-between gap-2 pl-1.5">
        <h1 className="text-xl font-bold tracking-tight text-foreground">Jobs</h1>
        <div className="flex items-center">
          <RefreshButton currentPage={1} compact />
          <ReportButton look="phone" />
          <button type="button" onClick={() => setOpen("search")} aria-label="Search jobs" className={iconButton}>
            <Search className="size-5" aria-hidden />
            {query && activeDot}
          </button>
          <button
            type="button"
            onClick={() => setOpen("filters")}
            aria-label={filters.activeLabels.length > 0 ? `Filters, ${filters.activeLabels.length} on` : "Filters"}
            className={iconButton}
          >
            <SlidersHorizontal className="size-5" aria-hidden />
            {filters.activeLabels.length > 0 && activeDot}
          </button>
          <button type="button" onClick={onAddJob} aria-label="Add a job" className={iconButton}>
            <Plus className="size-6" aria-hidden />
          </button>
        </div>
      </div>

      {(query || filters.activeLabels.length > 0) && (
        <div className="mt-2 flex gap-2 overflow-x-auto px-1">
          {query && (
            <ActiveChip onRemove={() => search("")} removeLabel="Clear search">
              &ldquo;{query}&rdquo;
            </ActiveChip>
          )}
          {filters.activeLabels.length > 0 && (
            <ActiveChip onRemove={filters.reset} removeLabel="Clear filters">
              {filters.activeLabels.join(", ")}
            </ActiveChip>
          )}
        </div>
      )}

      {/* At the top, so the keyboard can't cover it. */}
      <Sheet open={open === "search"} onOpenChange={(next) => !next && close()}>
        <SheetContent side="top" showCloseButton={false} className="px-3 pb-3 pt-[calc(var(--safe-top)+0.75rem)] md:hidden">
          <SheetTitle className="sr-only">Search jobs</SheetTitle>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              search(String(new FormData(e.currentTarget).get("query") ?? ""));
            }}
            className="flex items-center gap-2"
          >
            <input
              type="search"
              name="query"
              defaultValue={query}
              autoFocus
              enterKeyHint="search"
              autoComplete="off"
              aria-label="Title, company or skill"
              placeholder="Title, company or skill"
              className="h-12 min-w-0 flex-1 rounded-full border border-input bg-card px-4 text-base text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/25"
            />
            <button type="submit" className={phonePrimary}>
              Search
            </button>
          </form>
        </SheetContent>
      </Sheet>

      <AppDialog open={open === "filters"} onOpenChange={(next) => !next && close()} size="sm" className="md:hidden">
        <AppDialogHeader title="Filters" />
        <AppDialogBody padded={false}>
          <FilterFields filters={filters.draft} onChange={filters.change} />
        </AppDialogBody>
        <AppDialogFooter>
          <button
            type="button"
            onClick={() => {
              filters.reset();
              close();
            }}
            className={`${phoneSecondary} flex-1`}
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => {
              filters.apply();
              close();
            }}
            className={`${phonePrimary} flex-1`}
          >
            Show jobs
          </button>
        </AppDialogFooter>
      </AppDialog>
    </div>
  );
}

function ActiveChip({
  children,
  onRemove,
  removeLabel,
}: {
  children: React.ReactNode;
  onRemove: () => void;
  removeLabel: string;
}) {
  return (
    <span className="inline-flex h-11 min-w-0 max-w-full shrink-0 items-center rounded-full bg-primary-soft pl-4 text-sm font-semibold text-primary-soft-foreground">
      <span className="truncate">{children}</span>
      <button type="button" onClick={onRemove} aria-label={removeLabel} className="flex size-11 shrink-0 items-center justify-center rounded-full">
        <X className="size-4" aria-hidden />
      </button>
    </span>
  );
}
