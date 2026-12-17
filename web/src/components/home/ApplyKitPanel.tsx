"use client";

import React, { useEffect, useState } from "react";
import { useCoverLetter } from "@/components/cover-letter/CoverLetterProvider";
import { COVER_LETTER_CHANGED, type CoverLetterChangedDetail } from "@/lib/cover-letter-events";
import { toast } from "sonner";
import Link from "next/link";
import {
  Check,
  ClipboardList,
  Copy,
  Download,
  Loader2,
  Mail,
  PenLine,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { ApplyProfileChips, Job, ScreeningSnippet, ScreeningVault } from "@/types";
import { homeCard, sectionLabel, segmentItem, segmentTrack } from "@/components/shared/surfaces";

type KitTab = "details" | "questions" | "letter";

interface ApplyKitPanelProps {
  job: Job;
  candidateProfile: ApplyProfileChips;
  screeningVault: ScreeningVault;
  onSaveVault: (vault: ScreeningVault) => Promise<void>;
  hasApiKey: boolean;
  /** "panel" = card beside the job (desktop); "sheet" = inside the phone bottom sheet. */
  variant?: "panel" | "sheet";
}

const inputClass =
  "h-9 rounded-xl border border-input bg-card px-3 text-xs text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30";

const VAULT_FIELDS: { key: keyof ScreeningVault; label: string; placeholder: string }[] = [
  { key: "work_authorization", label: "Work auth", placeholder: "Work auth (e.g. Citizen / PR)" },
  { key: "sponsorship_required", label: "Sponsorship", placeholder: "Sponsorship (e.g. No)" },
  { key: "notice_period", label: "Notice", placeholder: "Notice period (e.g. 1 month)" },
  { key: "salary_expectation", label: "Salary", placeholder: "Salary expectation" },
  { key: "relocation_preference", label: "Relocation", placeholder: "Relocation / remote preference" },
  { key: "years_of_experience", label: "Experience", placeholder: "Years of experience (e.g. 6 yrs)" },
];

/**
 * Apply Kit: copyable details, screening answers and cover letter for the current job.
 * Parent keys it by job_id so per-job state (question, answer, letter) resets on each job.
 */
export function ApplyKitPanel({
  job,
  candidateProfile,
  screeningVault,
  onSaveVault,
  hasApiKey,
  variant = "panel",
}: ApplyKitPanelProps) {
  const [tab, setTab] = useState<KitTab>("details");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [isEditingVault, setIsEditingVault] = useState(false);
  const [isSavingVault, setIsSavingVault] = useState(false);
  const [draftVault, setDraftVault] = useState<ScreeningVault>(screeningVault);

  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [isDraftingAnswer, setIsDraftingAnswer] = useState(false);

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
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      toast.error("Couldn't copy. Your browser blocked the clipboard.");
    }
  };

  const handleSaveVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingVault(true);
    try {
      await onSaveVault(draftVault);
      setIsEditingVault(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save answers");
    } finally {
      setIsSavingVault(false);
    }
  };

  const handleDraftAnswer = async () => {
    if (!question.trim() || isDraftingAnswer) return;
    setIsDraftingAnswer(true);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/screening-answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: question.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to generate answer");
      setAnswer(data.answer || "");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to draft answer");
    } finally {
      setIsDraftingAnswer(false);
    }
  };


  const addSnippet = () => {
    const next: ScreeningSnippet = { id: `snippet_${Date.now()}`, label: "", value: "" };
    setDraftVault((prev) => ({ ...prev, custom_snippets: [...(prev.custom_snippets ?? []), next] }));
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

  const vaultChips = [
    ...VAULT_FIELDS.map((f) => ({
      id: f.key,
      label: f.label,
      value: screeningVault[f.key] as string | undefined,
    })),
    ...(screeningVault.custom_snippets ?? []).map((s) => ({
      id: `snip_${s.id}`,
      label: s.label,
      value: s.value,
    })),
  ].filter((c) => Boolean(c.value && c.value.trim()));

  const isSheet = variant === "sheet";

  return (
    <aside
      className={
        isSheet
          ? "flex flex-col"
          : `${homeCard} flex flex-col overflow-clip lg:h-full lg:min-h-0`
      }
    >
      {/* Header + tabs */}
      <div className={`shrink-0 ${isSheet ? "px-4 pt-3" : "px-4 pt-5 sm:px-5"}`}>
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
              { id: "details", label: "Copy details" },
              { id: "questions", label: "Questions" },
              { id: "letter", label: "Cover letter" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`${segmentItem(tab === t.id)} flex-1 justify-center`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className={`custom-scrollbar ${
          isSheet
            ? "px-4 py-4"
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
                    onCopy={() => copyText(chip.id, chip.value)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">
              Add your contact details and links in{" "}
              <Link href="/resume-studio" className="font-semibold text-primary underline">
                Resume Studio
              </Link>
              .
            </p>
          ))}

        {/* Questions */}
        {tab === "questions" && (
          <div className="space-y-5">
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h4 className={sectionLabel}>Saved answers</h4>
                <button
                  type="button"
                  onClick={() => {
                    if (!isEditingVault) setDraftVault(screeningVault);
                    setIsEditingVault((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary-soft cursor-pointer"
                >
                  <SlidersHorizontal className="size-3" />
                  {isEditingVault ? "Close" : "Edit"}
                </button>
              </div>

              {isEditingVault ? (
                <form onSubmit={handleSaveVault} className="space-y-2.5 rounded-xl border border-border/70 bg-muted/40 p-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {VAULT_FIELDS.map((f) => (
                      <input
                        key={f.key}
                        type="text"
                        placeholder={f.placeholder}
                        aria-label={f.label}
                        value={(draftVault[f.key] as string | undefined) || ""}
                        onChange={(e) => setDraftVault((p) => ({ ...p, [f.key]: e.target.value }))}
                        className={inputClass}
                      />
                    ))}
                  </div>

                  {(draftVault.custom_snippets ?? []).map((snip, idx) => (
                    <div key={snip.id} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        placeholder="Label"
                        value={snip.label}
                        onChange={(e) =>
                          setDraftVault((prev) => ({
                            ...prev,
                            custom_snippets: (prev.custom_snippets ?? []).map((s, i) =>
                              i === idx ? { ...s, label: e.target.value } : s,
                            ),
                          }))
                        }
                        className={`${inputClass} w-28`}
                      />
                      <input
                        type="text"
                        placeholder="Answer to reuse"
                        value={snip.value}
                        onChange={(e) =>
                          setDraftVault((prev) => ({
                            ...prev,
                            custom_snippets: (prev.custom_snippets ?? []).map((s, i) =>
                              i === idx ? { ...s, value: e.target.value } : s,
                            ),
                          }))
                        }
                        className={`${inputClass} flex-1`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraftVault((prev) => ({
                            ...prev,
                            custom_snippets: (prev.custom_snippets ?? []).filter((_, i) => i !== idx),
                          }))
                        }
                        className="rounded-full p-2 text-subtle-foreground hover:bg-danger-soft hover:text-danger cursor-pointer"
                        aria-label="Remove answer"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}

                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={addSnippet}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <Plus className="size-3" />
                      Add answer
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingVault}
                      className="h-8 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                    >
                      {isSavingVault ? "Saving..." : "Save"}
                    </button>
                  </div>
                </form>
              ) : vaultChips.length > 0 ? (
                <ul className="overflow-hidden rounded-xl border border-border/70">
                  {vaultChips.map((chip) => (
                    <li key={chip.id} className="border-b border-border/60 last:border-b-0">
                      <CopyRow
                        label={chip.label}
                        value={chip.value as string}
                        copied={copiedId === chip.id}
                        onCopy={() => copyText(chip.id, chip.value)}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Save your notice period, work rights and salary once, then copy them into any form.
                </p>
              )}
            </section>

            <section>
              <h4 className={`${sectionLabel} mb-2`}>Answer a question</h4>
              <textarea
                rows={3}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={`Paste a question from the form, e.g. "Why ${job.company}?"`}
                className="w-full resize-none rounded-xl border border-input bg-card px-3 py-2 text-xs text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  disabled={!question.trim() || isDraftingAnswer || !hasApiKey}
                  onClick={handleDraftAnswer}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                >
                  {isDraftingAnswer ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                  {isDraftingAnswer ? "Writing..." : "Write answer"}
                </button>
                {answer && (
                  <button
                    type="button"
                    onClick={() => copyText("qa_answer", answer)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3.5 text-xs font-semibold text-foreground-secondary hover:bg-surface-raised cursor-pointer"
                  >
                    {copiedId === "qa_answer" ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
                    {copiedId === "qa_answer" ? "Copied" : "Copy"}
                  </button>
                )}
              </div>
              {answer && (
                <p className="mt-3 whitespace-pre-wrap border-l-2 border-primary/70 pl-3 text-xs leading-relaxed text-foreground-secondary">
                  {answer}
                </p>
              )}
            </section>
          </div>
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
                    isSheet ? "max-h-72" : "max-h-96 lg:max-h-none lg:min-h-0 lg:flex-1"
                  }`}
                >
                  <p className="whitespace-pre-wrap text-[13px] leading-6 text-foreground-secondary">
                    {coverLetterContent}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText("cover_letter", coverLetterContent)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                  >
                    {copiedId === "cover_letter" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    {copiedId === "cover_letter" ? "Copied" : "Copy text"}
                  </button>
                  <a
                    href={`/api/jobs/${job.job_id}/cover-letter/pdf?download=true`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/70 bg-card px-4 text-xs font-semibold text-foreground-secondary hover:bg-surface-raised"
                  >
                    <Download className="size-3.5" />
                    PDF
                  </a>
                  <button
                    type="button"
                    onClick={() => openCoverLetter(job)}
                    className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                  >
                    <PenLine className="size-3.5" />
                    Edit or rewrite
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-5 text-center">
                <Mail className="mx-auto mb-2 size-5 text-subtle-foreground" />
                <p className="mb-3 text-xs text-muted-foreground">
                  No cover letter for this job yet.
                </p>
                <button
                  type="button"
                  disabled={!hasApiKey}
                  onClick={() => openCoverLetter(job)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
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

function CopyRow({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onCopy}
      title={`Copy ${label.toLowerCase()}`}
      className={`group flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors cursor-pointer ${
        copied ? "bg-success-soft" : "bg-card hover:bg-muted/60"
      }`}
    >
      <span className="w-20 shrink-0 text-[11px] font-semibold text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
        {copied ? "Copied!" : value}
      </span>
      {copied ? (
        <Check className="size-3.5 shrink-0 text-success" />
      ) : (
        <Copy className="size-3.5 shrink-0 text-subtle-foreground transition-colors group-hover:text-primary" />
      )}
    </button>
  );
}
