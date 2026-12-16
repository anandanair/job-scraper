"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Sparkles,
  Copy,
  Check,
  Download,
  Save,
  RotateCcw,
  Edit3,
  Eye,
  Building,
  MapPin,
  Trash2,
  Loader2,
  FileText,
  Sliders,
  CheckCircle2,
} from "lucide-react";
import { Job, Resume, CoverLetter, CoverLetterTone } from "@/types";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm-dialog";

interface CoverLetterStudioClientProps {
  job: Job;
  baseResume: Resume | null;
  initialCoverLetter: CoverLetter | null;
}

const TONE_OPTIONS: { id: CoverLetterTone; label: string; desc: string }[] = [
  {
    id: "confident_professional",
    label: "Confident & Professional",
    desc: "Balanced, assertive, and results-backed (Standard ATS)",
  },
  {
    id: "executive",
    label: "Executive & Strategic",
    desc: "Vision-focused, leadership, and high-level ROI",
  },
  {
    id: "technical",
    label: "Technical Deep-Dive",
    desc: "Architecture, engineering rigor, and stack mastery",
  },
  {
    id: "short_note",
    label: "Short Note / InMail",
    desc: "Concise elevator pitch (~150-180 words)",
  },
];

export default function CoverLetterStudioClient({
  job,
  baseResume,
  initialCoverLetter,
}: CoverLetterStudioClientProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const searchParams = useSearchParams();
  const source = searchParams.get("source");
  const backHref = source || `/jobs/${job.job_id}`;
  const backLabel = useMemo(() => {
    if (!source) return "Back to Job";
    if (source.includes("/applied")) return "Back to Applications";
    if (
      source.includes("/jobs/new") ||
      source.includes("/jobs/top-matches") ||
      source.includes("/jobs/tailored")
    ) {
      return "Back to Jobs";
    }
    if (source.startsWith("/jobs/")) return "Back to Job Details";
    return "Back";
  }, [source]);

  const [coverLetter, setCoverLetter] = useState<CoverLetter | null>(
    initialCoverLetter
  );
  const [content, setContent] = useState<string>(
    initialCoverLetter?.content || ""
  );
  const [tone, setTone] = useState<CoverLetterTone>(
    initialCoverLetter?.tone || "confident_professional"
  );
  const [customInstructions, setCustomInstructions] = useState<string>("");
  const [showOptions, setShowOptions] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<"edit" | "preview">("edit");
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [isCopied, setIsCopied] = useState<boolean>(false);

  // Dirty state detection
  const isDirty = useMemo(() => {
    if (!coverLetter) return Boolean(content.trim());
    return content !== coverLetter.content || tone !== coverLetter.tone;
  }, [coverLetter, content, tone]);

  // Statistics
  const stats = useMemo(() => {
    const text = content.trim();
    if (!text) return { words: 0, chars: 0, readMinutes: 0 };
    const words = text.split(/\s+/).filter(Boolean).length;
    const chars = text.length;
    const readMinutes = Math.max(1, Math.ceil(words / 200));
    return { words, chars, readMinutes };
  }, [content]);


  // Keyboard shortcut Ctrl+S / Cmd+S to save
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        if (isDirty && !isSaving && coverLetter) {
          handleSave();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDirty, isSaving, coverLetter, content, tone]);

  // 1. Generate or Regenerate
  const handleGenerate = async () => {
    setIsGenerating(true);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/cover-letter`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tone,
          customInstructions,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.details || "Failed to generate cover letter");
      }

      setCoverLetter(data.cover_letter);
      setContent(data.cover_letter.content);
      setTone(data.cover_letter.tone);
      setShowOptions(false);
      toast.success("Cover letter drafted successfully!");
      router.refresh();
    } catch (err: any) {
      console.error("Error generating cover letter:", err);
      toast.error(err.message);
    } finally {
      setIsGenerating(false);
    }
  };

  // 2. Save manual edits
  const handleSave = async () => {
    if (!content.trim()) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/cover-letter`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          tone,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.details || "Failed to save changes");
      }

      setCoverLetter(data.cover_letter);
      toast.success("Changes saved successfully!");
      router.refresh();
    } catch (err: any) {
      console.error("Error saving cover letter:", err);
      toast.error(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  // 3. Delete draft
  const handleDelete = async () => {
    const confirmed = await confirm({
      title: "Delete cover letter draft?",
      description:
        "This permanently deletes your saved cover letter for this role. You can always generate a new one later.",
      tone: "danger",
      confirmLabel: "Delete draft",
      cancelLabel: "Keep draft",
    });
    if (!confirmed) {
      return;
    }
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/cover-letter`, {
        method: "DELETE",
      });
      if (!res.ok) {
        throw new Error("Failed to delete draft");
      }
      setCoverLetter(null);
      setContent("");
      toast.success("Cover letter deleted");
      router.refresh();
    } catch (err: any) {
      console.error("Error deleting cover letter:", err);
      toast.error(err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  // 4. Copy to Clipboard
  const handleCopy = async () => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setIsCopied(true);
      toast.success("Cover letter copied to clipboard!");
      setTimeout(() => setIsCopied(false), 2500);
    } catch {
      toast.error("Failed to copy to clipboard");
    }
  };

  // Candidate info display
  const candidateName = baseResume?.name || "Your Name";
  const contactParts: string[] = [];
  if (baseResume?.email) contactParts.push(baseResume.email);
  if (baseResume?.phone) contactParts.push(baseResume.phone);
  if (baseResume?.location) contactParts.push(baseResume.location);

  const formattedDate = new Date().toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="min-h-screen bg-muted/60 pb-16">
      {/* Top Sticky Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          {/* Left: Back Link & Context */}
          <div className="flex items-center space-x-3">
            <Link
              href={backHref}
              className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              <span className="hidden sm:inline">{backLabel}</span>
            </Link>
            <div className="h-4 w-px bg-border" />
            <div>
              <h1 className="text-sm font-semibold text-foreground sm:text-base leading-tight line-clamp-1">
                Cover Letter: {job.job_title}
              </h1>
              <p className="text-xs text-muted-foreground flex items-center space-x-2">
                <span>{job.company}</span>
                {job.location && (
                  <>
                    <span>•</span>
                    <span>{job.location}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Right: Status badge & primary actions */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            {coverLetter && (
              <>
                {/* Stats badge */}
                <div className="hidden md:flex items-center px-2.5 py-1 text-xs font-medium text-muted-foreground bg-surface-raised rounded-full">
                  {stats.words} words • ~{stats.readMinutes} min
                </div>

                {/* Dirty indicator */}
                {isDirty && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-warning/12 text-warning-soft-foreground">
                    Unsaved
                  </span>
                )}

                {/* Copy to Clipboard */}
                <button
                  onClick={handleCopy}
                  className="inline-flex items-center px-3 py-1.5 text-xs sm:text-sm font-medium text-foreground-secondary bg-card border border-border-strong rounded-lg hover:bg-muted transition-colors shadow-sm"
                  title="Copy full cover letter to clipboard"
                >
                  {isCopied ? (
                    <>
                      <Check className="mr-1.5 h-4 w-4 text-success" />
                      <span className="text-success-soft-foreground font-semibold">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="mr-1.5 h-4 w-4 text-muted-foreground" />
                      <span className="hidden sm:inline">Copy Text</span>
                    </>
                  )}
                </button>

                {/* Download ATS PDF */}
                <a
                  href={`/api/jobs/${job.job_id}/cover-letter/pdf?download=true`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center px-3 py-1.5 text-xs sm:text-sm font-medium text-foreground-secondary bg-card border border-border-strong rounded-lg hover:bg-muted transition-colors shadow-sm"
                  title="Download ATS-standard PDF"
                >
                  <Download className="mr-1.5 h-4 w-4 text-muted-foreground" />
                  <span className="hidden sm:inline">Download PDF</span>
                </a>

                {/* Save Changes */}
                <button
                  onClick={handleSave}
                  disabled={!isDirty || isSaving}
                  className="inline-flex items-center px-3.5 py-1.5 text-xs sm:text-sm font-medium text-primary-foreground bg-primary rounded-lg hover:bg-primary/90 transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isSaving ? (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="mr-1.5 h-4 w-4" />
                  )}
                  Save
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="mx-auto max-w-4xl px-4 sm:px-6 pt-6">
        {/* If no cover letter exists yet: Empty State / Initial Generator */}
        {!coverLetter ? (
          <div className="bg-card rounded-2xl border border-border/80 shadow-sm p-6 sm:p-10 max-w-2xl mx-auto my-8">
            <div className="text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-soft text-purple border border-purple-border mb-5">
                <Sparkles className="h-7 w-7" />
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-foreground">
                Draft a Tailored Cover Letter
              </h2>
              <p className="mt-2 text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
                Generate an on-demand, ATS-optimized cover letter specifically crafted
                from your master resume and this job’s exact requirements.
              </p>
            </div>

            {/* Target Role Pill */}
            <div className="mt-6 p-4 rounded-xl bg-muted border border-border flex items-center justify-between text-xs sm:text-sm text-muted-foreground">
              <div className="flex items-center space-x-2">
                <Building className="h-4 w-4 text-subtle-foreground" />
                <span className="font-semibold text-foreground">{job.company}</span>
              </div>
              <div className="flex items-center space-x-2">
                <FileText className="h-4 w-4 text-subtle-foreground" />
                <span className="text-foreground-secondary">{job.job_title}</span>
              </div>
            </div>

            {/* Tone Selection */}
            <div className="mt-6">
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Select Tone
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {TONE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTone(opt.id)}
                    className={`flex flex-col text-left p-3 rounded-xl border text-xs sm:text-sm transition-all ${
                      tone === opt.id
                        ? "border-purple bg-purple-soft/50 text-purple-soft-foreground ring-2 ring-purple/20"
                        : "border-border hover:border-border-strong text-foreground-secondary bg-card"
                    }`}
                  >
                    <span className="font-semibold flex items-center justify-between">
                      {opt.label}
                      {tone === opt.id && (
                        <CheckCircle2 className="h-4 w-4 text-purple ml-1.5" />
                      )}
                    </span>
                    <span className="text-xs text-muted-foreground mt-0.5">{opt.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Custom Guidance */}
            <div className="mt-5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                Special Context or Focus (Optional)
              </label>
              <textarea
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder="e.g. Highlight my 5 years of remote work, or emphasize experience leading Kubernetes migrations..."
                rows={2}
                className="w-full text-xs sm:text-sm rounded-xl border border-border-strong p-3 focus:border-purple focus:outline-none focus:ring-1 focus:ring-purple placeholder-subtle-foreground"
              />
            </div>

            {/* Generate Action Button */}
            <div className="mt-8">
              <button
                onClick={handleGenerate}
                disabled={isGenerating}
                className="w-full flex items-center justify-center px-5 py-3 text-sm sm:text-base font-semibold text-purple-foreground bg-purple rounded-xl hover:bg-purple/90 transition-colors shadow-md shadow-purple/10 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    Analyzing Profile & Crafting Letter...
                  </>
                ) : (
                  <>
                    <Sparkles className="mr-2 h-5 w-5" />
                    Generate Cover Letter with AI
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          /* Active Studio: View & Edit Experience */
          <div className="space-y-4">
            {/* Toolbar row: View Toggle, Tone Selector & Options */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border shadow-sm">
              {/* Tab Switcher: Edit vs Preview */}
              <div className="inline-flex rounded-lg bg-surface-raised p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("edit")}
                  className={`inline-flex items-center px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    activeTab === "edit"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Edit3 className="mr-1.5 h-3.5 w-3.5" />
                  Edit Text
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("preview")}
                  className={`inline-flex items-center px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    activeTab === "preview"
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Eye className="mr-1.5 h-3.5 w-3.5" />
                  Clean Preview
                </button>
              </div>

              {/* Tone display & Re-draft Drawer Toggle */}
              <div className="flex items-center space-x-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setShowOptions(!showOptions)}
                  className={`inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    showOptions
                      ? "border-purple/50 bg-purple-soft text-purple-soft-foreground"
                      : "border-border bg-card text-foreground-secondary hover:bg-muted"
                  }`}
                >
                  <Sliders className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
                  Tone & Regenerate
                </button>

                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="p-1.5 text-subtle-foreground hover:text-danger hover:bg-danger-soft rounded-lg transition-colors"
                  title="Delete cover letter draft"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Inline Regeneration Panel */}
            {showOptions && (
              <div className="bg-purple-soft/60 border border-purple-border/80 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-purple-soft-foreground flex items-center">
                    <Sparkles className="mr-1.5 h-4 w-4 text-purple" />
                    Regenerate with AI
                  </h3>
                  <button
                    onClick={() => setShowOptions(false)}
                    className="text-xs text-purple hover:text-purple-soft-foreground"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {TONE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTone(opt.id)}
                      className={`text-left p-2.5 rounded-lg border text-xs transition-all ${
                        tone === opt.id
                          ? "border-purple bg-card text-purple-soft-foreground font-semibold shadow-xs"
                          : "border-purple-border/60 bg-purple-soft/40 text-foreground-secondary hover:bg-card"
                      }`}
                    >
                      <div>{opt.label}</div>
                      <div className="text-[11px] text-muted-foreground font-normal">{opt.desc}</div>
                    </button>
                  ))}
                </div>

                <div>
                  <textarea
                    value={customInstructions}
                    onChange={(e) => setCustomInstructions(e.target.value)}
                    placeholder="Specific tweaks? (e.g. 'Shorten the intro', 'Emphasize cloud architecture', etc.)"
                    rows={2}
                    className="w-full text-xs rounded-lg border border-purple-border bg-card p-2.5 focus:border-purple focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    onClick={handleGenerate}
                    disabled={isGenerating}
                    className="inline-flex items-center px-4 py-2 text-xs font-semibold text-purple-foreground bg-purple rounded-lg hover:bg-purple/90 transition-colors shadow-sm disabled:opacity-50"
                  >
                    {isGenerating ? (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    ) : (
                      <RotateCcw className="mr-1.5 h-4 w-4" />
                    )}
                    Regenerate Draft
                  </button>
                </div>
              </div>
            )}

            {/* Letter Stationery Canvas */}
            <div className="bg-card rounded-2xl border border-border/90 shadow-md p-6 sm:p-12 transition-all">
              {/* Header Letterhead */}
              <div className="border-b border-border pb-5 mb-6">
                <h2 className="text-xl sm:text-2xl font-bold uppercase tracking-wide text-foreground">
                  {candidateName}
                </h2>
                {contactParts.length > 0 && (
                  <p className="text-xs sm:text-sm text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    {contactParts.map((item, idx) => (
                      <span key={idx}>
                        {item}
                        {idx < contactParts.length - 1 && "  •  "}
                      </span>
                    ))}
                  </p>
                )}
              </div>

              {/* Date & Employer Block */}
              <div className="text-xs sm:text-sm text-muted-foreground mb-6 space-y-1">
                <p className="text-muted-foreground">{formattedDate}</p>
                <div className="pt-2 font-medium text-foreground">Hiring Team</div>
                <div className="text-muted-foreground">{job.company}</div>
                {job.location && <div className="text-muted-foreground">{job.location}</div>}
              </div>

              {/* Subject Line */}
              <div className="text-sm sm:text-base font-semibold text-foreground mb-6">
                RE: Application for {job.job_title}
              </div>

              {/* Main Content Area */}
              {activeTab === "edit" ? (
                <div>
                  <textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Write or edit your cover letter..."
                    rows={18}
                    className="w-full resize-y font-sans text-sm sm:text-base leading-relaxed text-foreground-secondary border-0 p-0 focus:ring-0 focus:outline-none placeholder-subtle-foreground"
                  />
                  <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs text-subtle-foreground">
                    <span>Pro tip: Press Ctrl+S / Cmd+S to save changes.</span>
                    <span>{stats.chars} characters</span>
                  </div>
                </div>
              ) : (
                /* Formatted Preview Mode */
                <div className="space-y-4 text-sm sm:text-base leading-relaxed text-foreground-secondary font-sans">
                  {content
                    .split(/\n\s*\n/)
                    .map((paragraph, i) => (
                      <p key={i} className="whitespace-pre-line">
                        {paragraph}
                      </p>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

    </div>
  );
}
