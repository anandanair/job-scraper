"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Experience,
  Job,
  Project,
  Resume,
  ResumeThemeConfig,
  ResumeStyleSetting,
  Links,
  TailoringPreferences,
} from "@/types";
import {
  DEFAULT_TAILORING_PREFERENCES,
  TAILORING_TONE_OPTIONS,
  hydrateResumeSectionFields,
  resolveResumeSectionConfig,
} from "@/lib/resume-sections";
import PreviewPane from "@/components/resume/PreviewPane";
import JobFitPanel from "@/components/jobs/tailored/JobFitPanel";
import { useCoverLetter } from "@/components/cover-letter/CoverLetterProvider";
import { UnsavedChangesBar } from "@/components/shared/UnsavedChangesBar";
import { iconPill, segmentItem, segmentTrack } from "@/components/shared/surfaces";
import { getCompanyAvatarClass, getCompanyInitials, jobPostingUrl } from "@/lib/applied-status";
import { targetPagesFor } from "@/lib/tailoring-fit";
import ResumeStyleSidebar from "@/components/resume-studio/ResumeStyleSidebar";
import {
  ResumeFormFields,
  type InlineAiAssistRequest,
} from "@/components/resume/ResumeFormFields";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Download,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  Mail,
  Palette,
  PanelLeftClose,
  Pencil,
  Sparkles,
  Target,
} from "lucide-react";

import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
} from "@/components/ui/app-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

// pdfjs needs browser APIs, so the saved-PDF view is loaded on the client only.
const SavedPdfView = dynamic(() => import("@/components/resume/SavedPdfView"), {
  ssr: false,
  loading: () => null,
});

const EDITOR_OPEN_KEY = "jobtrack-tailor-editor-open";

interface TailoredResumeStudioProps {
  jobId: string;
  resumeId: string;
  initialResume: Resume;
  initialThemeConfig: ResumeThemeConfig;
  savedPresets: ResumeStyleSetting[];
  fileName: string;
  initialJob?: Job | null;
  masterResume?: Resume | null;
}

type StudioTab = "content" | "style" | "fit";
type ViewMode = "pdf" | "preview";

/**
 * Per-job tailored resume studio.
 *
 * Opens as a focused PDF viewer (sidebar closed). Toggling the sidebar reveals
 * the Resume Studio editing experience (Content / Design & Style tabs) with a
 * live 1:1 preview. Every save is scoped to THIS customized resume only —
 * global personas and the master profile are never modified.
 */
export default function TailoredResumeStudio({
  jobId,
  resumeId,
  initialResume,
  initialThemeConfig,
  savedPresets,
  fileName,
  initialJob = null,
  masterResume = null,
}: TailoredResumeStudioProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { markJobMutated } = useRealtimeJobs();
  const { openCoverLetter } = useCoverLetter();

  // --- Viewer state ---
  // Editor starts closed (quick look + download); remember if the user prefers it open.
  const [editorOpen, setEditorOpenState] = useState(false);
  useEffect(() => {
    if (window.localStorage.getItem(EDITOR_OPEN_KEY) === "1" && window.innerWidth >= 1024) {
      setEditorOpenState(true);
    }
  }, []);
  const setEditorOpen = useCallback((open: boolean) => {
    setEditorOpenState(open);
    window.localStorage.setItem(EDITOR_OPEN_KEY, open ? "1" : "0");
  }, []);
  const [activeTab, setActiveTab] = useState<StudioTab>("content");
  const [viewMode, setViewMode] = useState<ViewMode>("preview");
  const [pdfTimestamp, setPdfTimestamp] = useState<number>(() => Date.now());

  // --- Editable state (scoped to this customized resume) ---
  const initialHydratedResume = hydrateResumeSectionFields(
    initialResume,
    initialThemeConfig
  );
  const [formData, setFormData] = useState<Resume>(initialHydratedResume);
  const [theme, setTheme] = useState<ResumeThemeConfig>(initialThemeConfig);

  // Baselines for Reset (last saved state of this resume)
  const baselineFormDataRef = useRef<Resume>(
    JSON.parse(JSON.stringify(initialHydratedResume))
  );
  const baselineThemeRef = useRef<ResumeThemeConfig>(
    JSON.parse(JSON.stringify(initialThemeConfig))
  );

  // --- UI status ---
  const [isSaving, setIsSaving] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const activePdfDataRef = useRef<Uint8Array | null>(null);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);

  // --- Tailoring, Rescore & Inline AI Assistant state ---
  const startScore = initialJob?.resume_score ?? null;
  const [liveScore, setLiveScore] = useState<number | null>(startScore);
  const [isRescoring, setIsRescoring] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [showRegenerateModal, setShowRegenerateModal] = useState(false);
  const [regenPrefs, setRegenPrefs] = useState<TailoringPreferences>(() => ({
    ...DEFAULT_TAILORING_PREFERENCES,
    ...(masterResume?.tailoring_preferences || {}),
    ...(initialResume.tailoring_preferences || {}),
  }));
  const [aiAssistBusyKey, setAiAssistBusyKey] = useState<string | null>(null);

  const pdfUrl = `/api/customized_resumes/${resumeId}/pdf?t=${pdfTimestamp}`;

  // --- Dirty check: any unsaved content or design change? ---
  const isDirty =
    JSON.stringify(formData) !== JSON.stringify(baselineFormDataRef.current) ||
    JSON.stringify(theme) !== JSON.stringify(baselineThemeRef.current);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // --- Content Form Handlers ---
  const updateField = (field: keyof Resume, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const updateNestedField = <T extends object>(
    section: keyof Resume,
    index: number,
    field: keyof T,
    value: any
  ) => {
    setFormData((prev) => {
      const arr = [...((prev[section] as any[]) || [])];
      arr[index] = { ...arr[index], [field]: value };
      return { ...prev, [section]: arr };
    });
  };

  const moveArrayItem = (
    section: keyof Resume,
    fromIndex: number,
    toIndex: number
  ) => {
    setFormData((prev) => {
      const arr = [...((prev[section] as any[]) || [])];
      if (toIndex < 0 || toIndex >= arr.length) return prev;
      const temp = arr[fromIndex];
      arr[fromIndex] = arr[toIndex];
      arr[toIndex] = temp;
      return { ...prev, [section]: arr };
    });
  };

  const updateLinkField = (field: keyof Links, value: string) => {
    setFormData((prev) => ({
      ...prev,
      links: Array.isArray(prev.links)
        ? prev.links
        : { ...(prev.links || {}), [field]: value },
    }));
  };

  const addArrayItem = (section: keyof Resume, template: object) => {
    setFormData((prev) => ({
      ...prev,
      [section]: [...((prev[section] as any[]) || []), template],
    }));
  };

  const removeArrayItem = (section: keyof Resume, index: number) => {
    setFormData((prev) => {
      const arr = [...((prev[section] as any[]) || [])];
      arr.splice(index, 1);
      return { ...prev, [section]: arr };
    });
  };

  // --- Persona selection: apply a COPY of a global persona to this resume ---
  const handleSelectPersona = (preset: ResumeStyleSetting) => {
    setTheme(JSON.parse(JSON.stringify(preset.theme_config)));
    toast.info(`Using "${preset.name}" for this resume`, { description: "Save to keep it. Your saved style is not changed." });
  };

  // --- Save: PATCH this customized resume only (content + theme snapshot) ---
  const handleSave = async () => {
    setIsSaving(true);
    try {
      const {
        id,
        created_at,
        parsed_at,
        last_updated,
        resume_link,
        ...cleanData
      } = formData;

      const response = await fetch(`/api/customized_resumes/${resumeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...cleanData,
          theme_config: theme,
        }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => null);
        throw new Error(err?.error || `Failed to save (HTTP ${response.status})`);
      }

      const updated: Resume = await response.json();

      baselineFormDataRef.current = JSON.parse(
        JSON.stringify(updated || formData)
      );
      baselineThemeRef.current = JSON.parse(JSON.stringify(theme));
      setFormData((prev) => ({ ...prev, ...(updated || {}) }));
      // Bust the PDF cache so the true-PDF view reflects the new snapshot
      setPdfTimestamp(Date.now());

      toast.success("Resume saved");
      return true;
    } catch (err: any) {
      toast.error(err.message || "Failed to save changes");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  // --- Rescore current live draft against the target JD ---
  const handleRescoreDraft = async () => {
    setIsRescoring(true);
    markJobMutated(jobId);
    try {
      const res = await fetch(`/api/jobs/${jobId}/rescore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeData: formData }),
      });
      markJobMutated(jobId);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to rescore draft");
      }
      if (typeof data.resume_score === "number") {
        setLiveScore(data.resume_score);
      }
      toast.success(`Match score: ${data.resume_score}%`);
    } catch (err: any) {
      toast.error(err.message || "Failed to rescore draft");
    } finally {
      setIsRescoring(false);
    }
  };

  // --- Regenerate tailored resume in-place with custom strategy preferences ---
  const handleRegenerateWithAi = async () => {
    setIsRegenerating(true);
    markJobMutated(jobId);
    try {
      const res = await fetch(`/api/jobs/${jobId}/customize-resume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          regenerate: true,
          target_length: regenPrefs.target_length,
          focus_tone: regenPrefs.focus_tone,
          custom_guidance: regenPrefs.custom_guidance || "",
        }),
      });
      markJobMutated(jobId);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || data?.details || "Failed to regenerate resume");
      }

      if (data.customized_resume) {
        const hydrated = hydrateResumeSectionFields(
          data.customized_resume as Resume,
          theme,
        );
        setFormData(hydrated);
        baselineFormDataRef.current = JSON.parse(JSON.stringify(hydrated));
      }
      if (typeof data.resume_score === "number") {
        setLiveScore(data.resume_score);
      }
      setPdfTimestamp(Date.now());
      setShowRegenerateModal(false);
      toast.success("Resume rewritten", { description: typeof data.resume_score === "number" ? `Match score: ${data.resume_score}%` : undefined });
    } catch (err: any) {
      toast.error(err.message || "Failed to regenerate resume");
    } finally {
      setIsRegenerating(false);
    }
  };

  // --- Inline AI Micro-Rewrite for Summary, Role, Project, or Custom Entry ---
  const handleInlineAiAssist = async (req: InlineAiAssistRequest) => {
    const busyKey =
      req.targetType === "summary"
        ? "summary"
        : req.targetType === "custom_entry"
          ? `custom-${req.customSectionId}-${req.index}`
          : `${req.targetType}-${req.index}`;

    setAiAssistBusyKey(busyKey);

    try {
      let currentText = "";
      let currentBullets: string[] = [];

      if (req.targetType === "summary") {
        currentText = formData.summary || "";
      } else if (req.targetType === "experience" && typeof req.index === "number") {
        const exp = formData.experience?.[req.index];
        currentBullets =
          exp?.bullets && exp.bullets.length > 0
            ? exp.bullets
            : exp?.description
              ? exp.description.split("\n").filter(Boolean)
              : [];
      } else if (req.targetType === "project" && typeof req.index === "number") {
        const proj = formData.projects?.[req.index];
        currentBullets =
          proj?.bullets && proj.bullets.length > 0
            ? proj.bullets
            : proj?.description
              ? proj.description.split("\n").filter(Boolean)
              : [];
      } else if (
        req.targetType === "custom_entry" &&
        req.customSectionId &&
        typeof req.index === "number"
      ) {
        const sec = (formData.custom_sections || []).find(
          (s) => s.id === req.customSectionId,
        );
        const entry = sec?.entries?.[req.index];
        currentBullets =
          entry?.bullets && entry.bullets.length > 0
            ? entry.bullets
            : entry?.description
              ? entry.description.split("\n").filter(Boolean)
              : [];
      }

      const res = await fetch(`/api/jobs/${jobId}/tailor-assist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: req.targetType,
          action: req.action,
          customPrompt: req.customPrompt,
          currentText,
          currentBullets,
          curationPlan: formData.curation_plan || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "AI rewrite failed");
      }

      if (req.targetType === "summary" && typeof data.summary === "string") {
        updateField("summary", data.summary);
      } else if (
        req.targetType === "experience" &&
        typeof req.index === "number" &&
        Array.isArray(data.bullets)
      ) {
        updateNestedField<Experience>("experience", req.index, "bullets", data.bullets);
        updateNestedField<Experience>(
          "experience",
          req.index,
          "description",
          data.bullets.join("\n"),
        );
      } else if (
        req.targetType === "project" &&
        typeof req.index === "number" &&
        Array.isArray(data.bullets)
      ) {
        updateNestedField<Project>("projects", req.index, "bullets", data.bullets);
        updateNestedField<Project>(
          "projects",
          req.index,
          "description",
          data.bullets.join("\n"),
        );
      } else if (
        req.targetType === "custom_entry" &&
        req.customSectionId &&
        typeof req.index === "number" &&
        Array.isArray(data.bullets)
      ) {
        setFormData((prev) => ({
          ...prev,
          custom_sections: (prev.custom_sections || []).map((sec) => {
            if (sec.id !== req.customSectionId) return sec;
            const entries = [...(sec.entries || [])];
            entries[req.index!] = {
              ...entries[req.index!],
              bullets: data.bullets,
              description: data.bullets.join("\n"),
            };
            return { ...sec, entries };
          }),
        }));
      }

      toast.success("AI edit added", { description: "Save to keep it." });
    } catch (err: any) {
      toast.error(err.message || "AI polish failed");
    } finally {
      setAiAssistBusyKey(null);
    }
  };

  const handleResetToBaseline = () => {
    setFormData(JSON.parse(JSON.stringify(baselineFormDataRef.current)));
    setTheme(JSON.parse(JSON.stringify(baselineThemeRef.current)));
    toast.success("Changes discarded");
  };

  // --- Download the PDF (from active live preview if unsaved, or persisted snapshot) ---
  const handleDownload = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const downloadName = fileName.toLowerCase().endsWith(".pdf")
        ? fileName
        : `${fileName}.pdf`;

      // If unsaved edits exist and the live preview has compiled PDF data, download it directly
      if (isDirty && activePdfDataRef.current && activePdfDataRef.current.byteLength > 0) {
        const blob = new Blob([activePdfDataRef.current.slice() as any], {
          type: "application/pdf",
        });
        if (blob.size > 0) {
          const blobUrl = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = blobUrl;
          link.download = downloadName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);

          toast.success("PDF downloaded", { description: "Includes your unsaved edits." });
          return;
        }
      }

      const response = await fetch(
        `/api/customized_resumes/${resumeId}/pdf?download=true`
      );
      if (!response.ok) {
        throw new Error(`Failed to download PDF (HTTP ${response.status})`);
      }
      const blob = await response.blob();
      if (!blob || blob.size === 0) {
        throw new Error("Downloaded PDF is empty");
      }
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = downloadName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);

      toast.success("PDF downloaded");
    } catch (err: any) {
      console.error("Error downloading PDF:", err);
      toast.error(err.message || "Error downloading PDF");
    } finally {
      setIsDownloading(false);
    }
  };

  // --- Close / navigation with unsaved-changes guard ---
  const getSourcePath = useCallback((): string => {
    const source = searchParams.get("source");
    if (source) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("source");
      const queryString = params.toString();
      if (!queryString) return source;
      return source.includes("?") ? `${source}&${queryString}` : `${source}?${queryString}`;
    }
    return `/jobs/${jobId}`;
  }, [searchParams, jobId]);

  const requestClose = () => {
    if (isDirty) {
      setShowUnsavedDialog(true);
      return;
    }
    router.push(getSourcePath());
  };

  const confirmClose = () => {
    setShowUnsavedDialog(false);
    router.push(getSourcePath());
  };

  // Escape closes the sidebar first (if open), then the viewer (when no modal is open)
  useEffect(() => {
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (showUnsavedDialog || showRegenerateModal) return;
      if (editorOpen) {
        setEditorOpen(false);
      } else {
        requestClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorOpen, setEditorOpen, showUnsavedDialog, showRegenerateModal, requestClose]);

  const jobContext = (() => {
    const source = searchParams.get("source") || "";
    if (source.includes("top-matches")) return "Top Matches";
    if (source.includes("applied")) return "Applied";
    if (source.includes("tailored")) return "Tailored";
    if (source.includes("new")) return "New Jobs";
    return null;
  })();

  const jobLink = initialJob ? initialJob.application_url || jobPostingUrl(initialJob) : null;
  const targetPages = targetPagesFor(regenPrefs.target_length);
  const tabs = [
    { id: "content", label: "Content", icon: FileText },
    { id: "style", label: "Design", icon: Palette },
    { id: "fit", label: "Job fit", icon: Target },
  ] as const;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      {/* Top bar */}
      <header className="shrink-0 border-b border-border/70 bg-card/80 px-3 py-2.5 backdrop-blur-xl sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={requestClose}
              className={iconPill}
              title={jobContext ? `Back to ${jobContext}` : "Back"}
              aria-label={jobContext ? `Back to ${jobContext}` : "Back"}
            >
              <ArrowLeft className="size-4" />
            </button>
            {initialJob && (
              <span
                className={`hidden size-9 shrink-0 items-center justify-center rounded-full bg-linear-to-br text-[11px] font-bold sm:flex ${getCompanyAvatarClass(initialJob.company)}`}
                aria-hidden
              >
                {getCompanyInitials(initialJob.company)}
              </span>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-bold text-foreground">
                  {initialJob?.job_title ?? "Tailored resume"}
                </h1>
                {isDirty && (
                  <span
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning-soft-foreground"
                    title="You have unsaved changes"
                  >
                    <span className="size-1.5 rounded-full bg-warning" /> Unsaved
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {initialJob ? `${initialJob.company} · ` : ""}Resume for this job only
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {liveScore !== null && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab("fit");
                  setEditorOpen(true);
                }}
                className="hidden items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 h-8 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised md:inline-flex cursor-pointer"
                title="Match score: see keywords and details"
              >
                <Target className={`size-3.5 ${liveScore >= 80 ? "text-success" : liveScore >= 60 ? "text-primary" : "text-warning"}`} />
                <span className="tabular-nums">{liveScore}% match</span>
                {startScore !== null && liveScore !== startScore && (
                  <span className={`tabular-nums ${liveScore > startScore ? "text-success" : "text-danger"}`}>
                    {liveScore > startScore ? "▲" : "▼"}
                    {Math.abs(liveScore - startScore)}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowRegenerateModal(true)}
              disabled={isRegenerating}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
              title="Have the AI rewrite this resume from your main resume"
            >
              <Sparkles className="size-3.5 text-primary" />
              <span className="hidden lg:inline">Rewrite with AI</span>
            </button>

            <button
              type="button"
              onClick={() =>
                openCoverLetter(
                  initialJob ?? { job_id: jobId, job_title: "This job", company: formData.name || "Company" },
                )
              }
              className="hidden h-8 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised sm:inline-flex cursor-pointer"
              title="Cover letter for this job"
            >
              <Mail className="size-3.5" />
              <span className="hidden lg:inline">Cover letter</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={isDownloading}
              title={isDirty ? "Download (includes unsaved edits)" : "Download PDF"}
              className={`${iconPill} lg:w-auto lg:gap-1.5 lg:px-3 lg:text-xs lg:font-semibold`}
            >
              {isDownloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              <span className="hidden lg:inline">Download</span>
            </button>

            {jobLink && (
              <a
                href={jobLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
                title="Open the job posting to apply"
              >
                <span className="max-sm:sr-only">Apply</span>
                <ExternalLink className="size-3.5" />
              </a>
            )}
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Editor */}
        {editorOpen && (
          <aside className="flex w-full min-h-0 shrink-0 flex-col border-r border-border/70 bg-muted/40 lg:w-[44%] xl:w-[40%]">
            <div className="shrink-0 space-y-2 border-b border-border/70 bg-card/60 px-3 py-2.5 sm:px-4">
              <div className="flex items-center justify-between gap-2">
                <div className={`${segmentTrack} flex-1 sm:flex-none`} role="tablist" aria-label="Editor sections">
                  {tabs.map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === id}
                      onClick={() => setActiveTab(id)}
                      className={`${segmentItem(activeTab === id)} flex-1 justify-center sm:flex-none`}
                    >
                      <Icon className={`size-3.5 ${activeTab === id ? "text-primary" : ""}`} />
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className={iconPill}
                  title="Hide editor"
                  aria-label="Hide editor"
                >
                  <PanelLeftClose className="size-4" />
                </button>
              </div>
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Info className="size-3 shrink-0" />
                Changes here only affect this job&apos;s resume, not your main resume.
              </p>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto custom-scrollbar p-3 pb-24 sm:p-4 sm:pb-24">
              {activeTab === "content" && (
                <ResumeFormFields
                  formData={formData}
                  updateField={updateField}
                  updateNestedField={updateNestedField}
                  updateLinkField={updateLinkField}
                  addArrayItem={addArrayItem}
                  removeArrayItem={removeArrayItem}
                  moveArrayItem={moveArrayItem}
                  editorMode="tailored"
                  masterResume={masterResume}
                  onAiAssist={handleInlineAiAssist}
                  aiAssistBusyKey={aiAssistBusyKey}
                />
              )}

              {activeTab === "style" && (
                <ResumeStyleSidebar
                  theme={theme}
                  onThemeChange={setTheme}
                  savedPresets={savedPresets}
                  selectedPersonaId={null}
                  onSelectPersona={handleSelectPersona}
                  onActivatePersona={() => {}}
                  onDeletePersona={() => {}}
                  onSaveAsNewPersona={() => {}}
                  isSavingPersona={false}
                  showPersonaManagement={false}
                />
              )}

              {activeTab === "fit" && (
                <JobFitPanel
                  job={initialJob}
                  draft={formData}
                  masterResume={masterResume}
                  score={liveScore}
                  startScore={startScore}
                  isRescoring={isRescoring}
                  onRescore={handleRescoreDraft}
                  onAddExperience={(exp) => {
                    addArrayItem("experience", { ...exp, hidden: false });
                    toast.success(`Added "${exp.job_title}"`);
                  }}
                  onAddProject={(proj) => {
                    addArrayItem("projects", { ...proj, hidden: false });
                    toast.success(`Added "${proj.name}"`);
                  }}
                  onAddCustomSection={(cs) => {
                    const { sectionOrder } = resolveResumeSectionConfig(formData);
                    updateField("custom_sections", [...(formData.custom_sections || []), cs]);
                    if (!sectionOrder.includes(cs.id)) {
                      updateField("section_order", [...sectionOrder, cs.id]);
                    }
                    toast.success(`Added "${cs.title}"`);
                  }}
                />
              )}
            </div>
          </aside>
        )}

        {/* Preview */}
        <div className={`flex min-w-0 flex-1 flex-col bg-surface-raised/60 ${editorOpen ? "max-lg:hidden" : ""}`}>
          <PreviewPane
            className="flex-1"
            resume={formData}
            theme={theme}
            onThemeChange={setTheme}
            targetPages={targetPages}
            onPdfReady={(data) => {
              activePdfDataRef.current = data;
            }}
            note={
              isDirty && viewMode === "preview" ? (
                <span className="text-[11px] font-medium text-warning-soft-foreground">Showing unsaved edits</span>
              ) : viewMode === "pdf" && isDirty ? (
                <span className="text-[11px] font-medium text-warning-soft-foreground">Last saved version</span>
              ) : null
            }
            toolbarExtra={
              <>
                {!editorOpen && (
                  <button
                    type="button"
                    onClick={() => setEditorOpen(true)}
                    className="inline-flex h-7 items-center gap-1.5 rounded-full bg-inverse px-3 text-xs font-semibold text-inverse-foreground transition-colors hover:bg-inverse-hover cursor-pointer"
                  >
                    <Pencil className="size-3.5" /> Edit
                  </button>
                )}
                <div className={`${segmentTrack} hidden sm:inline-flex`} role="group" aria-label="Preview type">
                  <button
                    type="button"
                    aria-pressed={viewMode === "preview"}
                    onClick={() => setViewMode("preview")}
                    className={segmentItem(viewMode === "preview")}
                    title="Updates as you edit"
                  >
                    Live
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === "pdf"}
                    onClick={() => setViewMode("pdf")}
                    className={segmentItem(viewMode === "pdf")}
                    title="The saved PDF, exactly as it downloads"
                  >
                    Saved PDF
                  </button>
                </div>
              </>
            }
            renderBody={viewMode === "pdf" ? (scale) => <SavedPdfView url={pdfUrl} scale={scale} /> : undefined}
          />
        </div>
      </div>

      <UnsavedChangesBar
        isDirty={isDirty && !showUnsavedDialog && !showRegenerateModal}
        isSaving={isSaving}
        onReset={handleResetToBaseline}
        onSave={handleSave}
        zClass="z-[55]"
      />

      {/* Regenerate with AI Modal */}
      <AppDialog
        open={showRegenerateModal}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setShowRegenerateModal(false);
        }}
        size="md"
        dismissible={!isRegenerating}
      >
        <AppDialogHeader
          icon={<Sparkles className="size-4.5" />}
          tone="brand"
          title="Rewrite this resume with AI"
          description="Builds a fresh version from your main resume. Your current edits to this one will be replaced."
        />

        <AppDialogBody className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-foreground-secondary">
                Length
              </label>
              <select
                value={regenPrefs.target_length}
                onChange={(e) =>
                  setRegenPrefs((prev) => ({
                    ...prev,
                    target_length: e.target
                      .value as TailoringPreferences["target_length"],
                  }))
                }
                className="w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="1_page">Strict 1-Page (High Impact)</option>
                <option value="2_page">Balanced 2-Page (Standard)</option>
                <option value="auto">Auto (1–2 Pages)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-foreground-secondary">
                Focus
              </label>
              <select
                value={regenPrefs.focus_tone}
                onChange={(e) =>
                  setRegenPrefs((prev) => ({
                    ...prev,
                    focus_tone: e.target
                      .value as TailoringPreferences["focus_tone"],
                  }))
                }
                className="w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {TAILORING_TONE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-foreground-secondary">
              Custom Tailoring Guidance (optional)
            </label>
            <textarea
              rows={3}
              value={regenPrefs.custom_guidance || ""}
              onChange={(e) =>
                setRegenPrefs((prev) => ({
                  ...prev,
                  custom_guidance: e.target.value,
                }))
              }
              placeholder="e.g. Emphasize distributed systems & leadership; condense 2019 role to 1 bullet..."
              className="w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
        </AppDialogBody>

        <AppDialogFooter>
          <button
            type="button"
            disabled={isRegenerating}
            onClick={() => setShowRegenerateModal(false)}
            className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isRegenerating}
            onClick={handleRegenerateWithAi}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-inverse px-4 text-xs font-semibold text-inverse-foreground shadow-xs transition-colors hover:bg-inverse-hover disabled:opacity-50 cursor-pointer"
          >
            {isRegenerating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Rewriting…</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>Rewrite resume</span>
              </>
            )}
          </button>
        </AppDialogFooter>
      </AppDialog>

      {/* Unsaved changes dialog */}
      <ConfirmDialog
        open={showUnsavedDialog}
        onOpenChange={setShowUnsavedDialog}
        tone="danger"
        icon={<AlertTriangle className="size-5 text-warning" />}
        title="Unsaved changes"
        description="You have unsaved edits to this resume. Leaving now will throw them away."
        cancelLabel="Keep editing"
        isConfirming={isSaving}
        secondaryAction={{
          label: "Save & close",
          variant: "default",
          icon: <Check className="size-4" />,
          onClick: async () => {
            const saved = await handleSave();
            if (saved) confirmClose();
          },
        }}
        confirmLabel="Discard"
        onConfirm={confirmClose}
      />

    </div>
  );
}
