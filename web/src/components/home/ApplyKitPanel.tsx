"use client";

import React, { useEffect, useState } from "react";
import { useCoverLetter } from "@/components/cover-letter/CoverLetterProvider";
import { COVER_LETTER_CHANGED, type CoverLetterChangedDetail } from "@/lib/cover-letter-events";
import { toast } from "sonner";
import { copyToClipboard } from "@/lib/clipboard";
import Link from "next/link";
import {
  Check,
  ClipboardList,
  Copy,
  Download,
  Loader2,
  Mail,
  PenLine,
  Sparkles,
} from "lucide-react";
import type { ApplyProfileChips, Job, ScreeningVault } from "@/types";
import { homeCard, segmentItem, segmentTrack } from "@/components/shared/surfaces";
import { CopyRow } from "@/components/apply-kit/CopyRow";
import { QuestionsTab } from "@/components/apply-kit/QuestionsTab";

type KitTab = "details" | "questions" | "letter";

interface ApplyKitPanelProps {
  job: Job;
  candidateProfile: ApplyProfileChips;
  screeningVault: ScreeningVault;
  onSaveVault: (vault: ScreeningVault) => Promise<void>;
  hasApiKey: boolean;
  /** "panel" = card beside the job; "sheet" = inside a bottom sheet; "screen" = part of the phone Apply screen. */
  variant?: "panel" | "sheet" | "screen";
  /** Ids copied earlier (ticks that stay) and a call for each new copy. */
  copiedIds?: string[];
  onCopied?: (id: string) => void;
}

/**
 * Apply Kit: copyable details, screening answers and cover letter for the current job.
 * Parent keys it by job_id so per-job state (questions, letter) resets on each job.
 */
export function ApplyKitPanel({
  job,
  candidateProfile,
  screeningVault,
  onSaveVault,
  hasApiKey,
  variant = "panel",
  copiedIds = [],
  onCopied,
}: ApplyKitPanelProps) {
  const [tab, setTab] = useState<KitTab>("details");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { openCoverLetter } = useCoverLetter();
  const [coverLetterContent, setCoverLetterContent] = useState<string | null>(null);
  const [isLoadingCoverLetter, setIsLoadingCoverLetter] = useState(Boolean(job.cover_letters));

  useEffect(() => {
    if (!job.cover_letters) return;
    let active = true;
    fetch(`/api/jobs/${job.job_id}/cover-letter`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.cover_letter?.content) setCoverLetterContent(data.cover_letter.content);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoadingCoverLetter(false);
      });
    return () => {
      active = false;
    };
  }, [job.job_id, job.cover_letters]);

  // Stay in step with the cover letter panel.
  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<CoverLetterChangedDetail>).detail;
      if (detail.jobId === job.job_id) setCoverLetterContent(detail.content);
    };
    window.addEventListener(COVER_LETTER_CHANGED, onChange);
    return () => window.removeEventListener(COVER_LETTER_CHANGED, onChange);
  }, [job.job_id]);

  const copyText = async (id: string, value?: string | null) => {
    if (!value) return;
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedId(id);
      onCopied?.(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } else {
      toast.error("Couldn't copy. Your browser blocked the clipboard.");
    }
  };

  const profileChips = [
    { id: "email", label: "Email", value: candidateProfile.email },
    { id: "phone", label: "Phone", value: candidateProfile.phone },
    { id: "location", label: "Location", value: candidateProfile.location },
    { id: "title", label: "Title", value: candidateProfile.professional_title },
    ...candidateProfile.links.map((l, idx) => ({
      id: `link_${l.id || idx}`,
      label: l.label || "Link",
      value: l.url,
    })),
  ].filter((c) => Boolean(c.value && c.value.trim()));

  const isScreen = variant === "screen";
  const isSheet = variant === "sheet" || isScreen;

  return (
    <aside
      className={
        isSheet
          ? "flex flex-col"
          : `${homeCard} flex flex-col overflow-clip lg:h-full lg:min-h-0`
      }
    >
      {/* Header + tabs */}
      <div className={`shrink-0 ${isScreen ? "sticky top-0 z-10 bg-background px-4 py-3" : isSheet ? "px-4 pt-3" : "px-4 pt-5 sm:px-5"}`}>
        {!isSheet && (
          <div className="mb-4 flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-full bg-primary-soft text-primary">
              <ClipboardList className="size-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground">Apply Kit</h3>
              <p className="truncate text-[11px] text-muted-foreground">
                Click to copy, then paste into the {job.company} form
              </p>
            </div>
          </div>
        )}
        <div className={`${segmentTrack} w-full`} role="tablist">
          {(
            [
              { id: "details", label: isScreen ? "Details" : "Copy details" },
              { id: "questions", label: "Questions" },
              { id: "letter", label: isScreen ? "Letter" : "Cover letter" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`${segmentItem(tab === t.id)} flex-1 justify-center max-md:h-11 max-md:text-sm`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className={`custom-scrollbar ${
          isSheet
            ? isScreen ? "px-4 pb-6 pt-1" : "px-4 py-4"
            : "px-4 pb-5 pt-4 sm:px-5 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto"
        }`}
      >
        {/* Copy details */}
        {tab === "details" &&
          (profileChips.length > 0 ? (
            <ul className="overflow-hidden rounded-xl border border-border/70">
              {profileChips.map((chip) => (
                <li key={chip.id} className="border-b border-border/60 last:border-b-0">
                  <CopyRow
                    label={chip.label}
                    value={chip.value as string}
                    copied={copiedId === chip.id}
                    ticked={copiedIds.includes(chip.id)}
                    onCopy={() => copyText(chip.id, chip.value)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs max-md:text-sm text-muted-foreground">
              Add your contact details and links in{" "}
              <Link href="/resume-studio" className="font-semibold text-primary underline">
                Resume Studio
              </Link>
              .
            </p>
          ))}

        {/* Questions */}
        {tab === "questions" && (
          <QuestionsTab
            job={job}
            hasApiKey={hasApiKey}
            screeningVault={screeningVault}
            onSaveVault={onSaveVault}
            copiedIds={copiedIds}
            onCopied={onCopied}
          />
        )}

        {/* Cover letter */}
        {tab === "letter" && (
          <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1">
            {isLoadingCoverLetter ? (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                Loading your cover letter...
              </div>
            ) : coverLetterContent ? (
              <>
                <div
                  className={`custom-scrollbar overflow-y-auto rounded-xl border border-border/70 bg-muted/30 px-4 py-3.5 ${
                    isScreen ? "" : isSheet ? "max-h-72" : "max-h-96 lg:max-h-none lg:min-h-0 lg:flex-1"
                  }`}
                >
                  <p className="whitespace-pre-wrap text-[13px] max-md:text-base leading-6 text-foreground-secondary">
                    {coverLetterContent}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText("cover_letter", coverLetterContent)}
                    className="inline-flex h-9 max-md:h-11 max-md:text-sm items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                  >
                    {copiedId === "cover_letter" || copiedIds.includes("cover_letter") ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    {copiedId === "cover_letter" ? "Copied" : "Copy text"}
                  </button>
                  <a
                    href={`/api/jobs/${job.job_id}/cover-letter/pdf?download=true`}
                    className="inline-flex h-9 max-md:h-11 max-md:text-sm items-center gap-1.5 rounded-full border border-border/70 bg-card px-4 text-xs font-semibold text-foreground-secondary hover:bg-surface-raised"
                  >
                    <Download className="size-3.5" />
                    PDF
                  </a>
                  <button
                    type="button"
                    onClick={() => openCoverLetter(job)}
                    className="ml-auto inline-flex h-9 max-md:h-11 max-md:text-sm items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                  >
                    <PenLine className="size-3.5" />
                    Edit or rewrite
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-5 text-center">
                <Mail className="mx-auto mb-2 size-5 text-subtle-foreground" />
                <p className="mb-3 text-xs max-md:text-sm text-muted-foreground">
                  No cover letter for this job yet.
                </p>
                <button
                  type="button"
                  disabled={!hasApiKey}
                  onClick={() => openCoverLetter(job)}
                  className="inline-flex h-8 max-md:h-11 max-md:text-sm items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="size-3.5" />
                  Write cover letter
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
