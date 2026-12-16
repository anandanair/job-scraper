"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Copy,
  Check,
  Sparkles,
  Loader2,
  Mail,
  Download,
  SlidersHorizontal,
  Plus,
  Trash2,
  ExternalLink,
  ClipboardCheck,
  Wand2,
} from "lucide-react";
import type {
  ApplyProfileChips,
  Job,
  ScreeningSnippet,
  ScreeningVault,
} from "@/types";

interface ApplyKitPanelProps {
  job: Job;
  candidateProfile: ApplyProfileChips;
  screeningVault: ScreeningVault;
  onSaveVault: (vault: ScreeningVault) => Promise<void>;
  hasApiKey: boolean;
}

export function ApplyKitPanel({
  job,
  candidateProfile,
  screeningVault,
  onSaveVault,
  hasApiKey,
}: ApplyKitPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [isEditingVault, setIsEditingVault] = useState(false);
  const [isSavingVault, setIsSavingVault] = useState(false);
  const [draftVault, setDraftVault] = useState<ScreeningVault>(screeningVault);

  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [qaError, setQaError] = useState<string | null>(null);
  const [isDraftingAnswer, setIsDraftingAnswer] = useState(false);

  const [coverLetterContent, setCoverLetterContent] = useState<string | null>(null);
  const [isLoadingCoverLetter, setIsLoadingCoverLetter] = useState(false);
  const [isGeneratingCoverLetter, setIsGeneratingCoverLetter] = useState(false);
  const [coverLetterError, setCoverLetterError] = useState<string | null>(null);

  useEffect(() => {
    setDraftVault(screeningVault);
  }, [screeningVault]);

  useEffect(() => {
    setQuestion("");
    setAnswer("");
    setQaError(null);
    setCoverLetterError(null);
    setCoverLetterContent(null);

    if (!job.cover_letters) return;
    let active = true;
    setIsLoadingCoverLetter(true);
    fetch(`/api/jobs/${job.job_id}/cover-letter`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.cover_letter?.content) {
          setCoverLetterContent(data.cover_letter.content);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoadingCoverLetter(false);
      });

    return () => {
      active = false;
    };
  }, [job.job_id, job.cover_letters]);

  const copyText = async (id: string, value?: string | null) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSaveVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingVault(true);
    try {
      await onSaveVault(draftVault);
      setIsEditingVault(false);
    } finally {
      setIsSavingVault(false);
    }
  };

  const handleDraftAnswer = async () => {
    if (!question.trim() || isDraftingAnswer) return;
    setIsDraftingAnswer(true);
    setQaError(null);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/screening-answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: question.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to generate answer");
      }
      setAnswer(data.answer || "");
    } catch (err) {
      setQaError(err instanceof Error ? err.message : "Failed to draft answer");
    } finally {
      setIsDraftingAnswer(false);
    }
  };

  const handleGenerateCoverLetter = async () => {
    if (isGeneratingCoverLetter) return;
    setIsGeneratingCoverLetter(true);
    setCoverLetterError(null);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/cover-letter`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tone: "confident_professional" }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to generate cover letter");
      }
      setCoverLetterContent(data.cover_letter?.content || "");
    } catch (err) {
      setCoverLetterError(
        err instanceof Error ? err.message : "Failed to generate cover letter",
      );
    } finally {
      setIsGeneratingCoverLetter(false);
    }
  };

  const addSnippet = () => {
    const next: ScreeningSnippet = {
      id: `snippet_${Date.now()}`,
      label: "",
      value: "",
    };
    setDraftVault((prev) => ({
      ...prev,
      custom_snippets: [...(prev.custom_snippets ?? []), next],
    }));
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
    { id: "work_auth", label: "Work Auth", value: screeningVault.work_authorization },
    { id: "sponsorship", label: "Sponsorship", value: screeningVault.sponsorship_required },
    { id: "notice", label: "Notice", value: screeningVault.notice_period },
    { id: "salary", label: "Salary", value: screeningVault.salary_expectation },
    { id: "relocation", label: "Relocation", value: screeningVault.relocation_preference },
    { id: "yoe", label: "Experience", value: screeningVault.years_of_experience },
    ...(screeningVault.custom_snippets ?? []).map((s) => ({
      id: `snip_${s.id}`,
      label: s.label,
      value: s.value,
    })),
  ].filter((c) => Boolean(c.value && c.value.trim()));

  return (
    <aside className="flex flex-col gap-2.5 rounded-2xl border border-zinc-200 bg-white p-3.5 sm:p-4 shadow-sm lg:h-full lg:min-h-0 lg:overflow-y-auto custom-scrollbar">
      {/* Cockpit Header */}
      <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100">
            <ClipboardCheck className="h-3.5 w-3.5" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-zinc-900">Apply Kit</h3>
            <p className="text-[10px] text-zinc-500">
              1-tap fillers & AI answers for {job.company}
            </p>
          </div>
        </div>
      </div>

      {/* 1. Profile & Links 2-Column Copy Grid */}
      <div>
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
          Profile & Links
        </p>
        {profileChips.length > 0 ? (
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {profileChips.map((chip) => {
              const isCopied = copiedId === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => copyText(chip.id, chip.value)}
                  title={chip.value}
                  className={`group flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-all cursor-pointer ${
                    isCopied
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                      : "border-zinc-200 bg-zinc-50/70 text-zinc-700 hover:border-indigo-300 hover:bg-indigo-50/40"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 group-hover:text-indigo-600">
                      {chip.label}
                    </div>
                    <div className="truncate text-xs font-medium text-zinc-800">
                      {isCopied ? "Copied to clipboard!" : chip.value}
                    </div>
                  </div>
                  {isCopied ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0 text-zinc-400 group-hover:text-indigo-600" />
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-zinc-400">
            Add contact details & links in{" "}
            <Link href="/resume-studio" className="text-indigo-600 underline">
              Resume Studio
            </Link>
            .
          </p>
        )}
      </div>

      {/* 2. Screening Defaults Vault */}
      <div className="border-t border-zinc-100 pt-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Screening Defaults
          </p>
          <button
            type="button"
            onClick={() => setIsEditingVault((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 cursor-pointer"
          >
            <SlidersHorizontal className="h-3 w-3" />
            {isEditingVault ? "Close" : "Edit Defaults"}
          </button>
        </div>

        {isEditingVault ? (
          <form
            onSubmit={handleSaveVault}
            className="space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50/80 p-3"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Work Auth (e.g. Citizen / PR)"
                value={draftVault.work_authorization || ""}
                onChange={(e) =>
                  setDraftVault((p) => ({ ...p, work_authorization: e.target.value }))
                }
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Sponsorship (e.g. No)"
                value={draftVault.sponsorship_required || ""}
                onChange={(e) =>
                  setDraftVault((p) => ({ ...p, sponsorship_required: e.target.value }))
                }
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Notice Period (e.g. 1 month)"
                value={draftVault.notice_period || ""}
                onChange={(e) =>
                  setDraftVault((p) => ({ ...p, notice_period: e.target.value }))
                }
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Salary Framing"
                value={draftVault.salary_expectation || ""}
                onChange={(e) =>
                  setDraftVault((p) => ({ ...p, salary_expectation: e.target.value }))
                }
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Relocation / Remote Pref"
                value={draftVault.relocation_preference || ""}
                onChange={(e) =>
                  setDraftVault((p) => ({ ...p, relocation_preference: e.target.value }))
                }
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Years of Experience (e.g. 6 yrs)"
                value={draftVault.years_of_experience || ""}
                onChange={(e) =>
                  setDraftVault((p) => ({ ...p, years_of_experience: e.target.value }))
                }
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {(draftVault.custom_snippets ?? []).map((snip, idx) => (
              <div key={snip.id} className="flex items-start gap-1.5">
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
                  className="w-28 rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Reusable snippet value"
                  value={snip.value}
                  onChange={(e) =>
                    setDraftVault((prev) => ({
                      ...prev,
                      custom_snippets: (prev.custom_snippets ?? []).map((s, i) =>
                        i === idx ? { ...s, value: e.target.value } : s,
                      ),
                    }))
                  }
                  className="flex-1 rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setDraftVault((prev) => ({
                      ...prev,
                      custom_snippets: (prev.custom_snippets ?? []).filter(
                        (_, i) => i !== idx,
                      ),
                    }))
                  }
                  className="p-1.5 text-zinc-400 hover:text-rose-600 cursor-pointer"
                  aria-label="Remove snippet"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={addSnippet}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 hover:text-zinc-900 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                Add Snippet
              </button>
              <button
                type="submit"
                disabled={isSavingVault}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {isSavingVault ? "Saving..." : "Save Defaults"}
              </button>
            </div>
          </form>
        ) : vaultChips.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {vaultChips.map((chip) => {
              const isCopied = copiedId === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => copyText(chip.id, chip.value)}
                  title={chip.value}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    isCopied
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-zinc-200 bg-white text-zinc-700 hover:border-indigo-300 hover:bg-indigo-50/40"
                  }`}
                >
                  {isCopied ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3 text-zinc-400" />
                  )}
                  <span>
                    {isCopied
                      ? "Copied"
                      : `${chip.label}: ${chip.value?.slice(0, 22)}${(chip.value?.length || 0) > 22 ? "…" : ""}`}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-zinc-400">
            Save notice period, work auth, or salary framing once for 1-tap copying.
          </p>
        )}
      </div>

      {/* 3. AI Screening Question Assistant */}
      <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-2.5">
        <div className="mb-1.5 flex items-center gap-1.5">
          <Wand2 className="h-3.5 w-3.5 text-indigo-600" />
          <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-800">
            ATS Question Assistant
          </p>
        </div>
        <textarea
          rows={2}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={`Paste a form question (e.g. "Why ${job.company}?")`}
          className="w-full rounded-xl border border-indigo-200/80 bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none"
        />
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={!question.trim() || isDraftingAnswer || !hasApiKey}
            onClick={handleDraftAnswer}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {isDraftingAnswer ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{isDraftingAnswer ? "Drafting..." : "Draft Answer"}</span>
          </button>

          {answer && (
            <button
              type="button"
              onClick={() => copyText("qa_answer", answer)}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
            >
              {copiedId === "qa_answer" ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedId === "qa_answer" ? "Copied" : "Copy Answer"}</span>
            </button>
          )}
        </div>
        {qaError && <p className="mt-1.5 text-xs text-rose-600">{qaError}</p>}
        {answer && (
          <div className="mt-2.5 rounded-xl border border-indigo-200/70 bg-white p-3 text-xs leading-relaxed text-zinc-800 whitespace-pre-wrap shadow-2xs">
            {answer}
          </div>
        )}
      </div>

      {/* 4. Inline Cover Letter Strip */}
      <div className="border-t border-zinc-100 pt-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Cover Letter
          </p>
          <Link
            href={`/jobs/${job.job_id}/cover-letter?source=${encodeURIComponent("/")}`}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 hover:text-zinc-900"
          >
            <span>Open Studio</span>
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>

        {coverLetterError && (
          <p className="mb-2 text-xs text-rose-600">{coverLetterError}</p>
        )}

        {isLoadingCoverLetter ? (
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Loading saved cover letter...</span>
          </div>
        ) : coverLetterContent ? (
          <div className="space-y-2">
            <p className="line-clamp-2 rounded-lg border border-violet-100 bg-violet-50/40 px-3 py-2 text-[11px] leading-relaxed text-zinc-700">
              {coverLetterContent}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => copyText("cover_letter", coverLetterContent)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100 cursor-pointer"
              >
                {copiedId === "cover_letter" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedId === "cover_letter" ? "Copied Text" : "Copy Text"}</span>
              </button>
              <a
                href={`/api/jobs/${job.job_id}/cover-letter/pdf?download=true`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                <Download className="h-3.5 w-3.5 text-zinc-500" />
                <span>Download PDF</span>
              </a>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={isGeneratingCoverLetter || !hasApiKey}
            onClick={handleGenerateCoverLetter}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50/70 px-3 py-2 text-xs font-semibold text-violet-700 transition-colors hover:bg-violet-100 disabled:opacity-50 cursor-pointer"
          >
            {isGeneratingCoverLetter ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Mail className="h-3.5 w-3.5" />
            )}
            <span>
              {isGeneratingCoverLetter ? "Drafting Cover Letter..." : "Generate Tailored Cover Letter"}
            </span>
          </button>
        )}
      </div>
    </aside>
  );
}
