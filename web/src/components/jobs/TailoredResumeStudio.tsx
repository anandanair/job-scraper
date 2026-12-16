"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Document, Page, pdfjs } from "react-pdf";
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
  ONE_PAGE_TOLERANCE_PX,
} from "@/lib/resume-preview";
import {
  DEFAULT_TAILORING_PREFERENCES,
  TAILORING_TONE_OPTIONS,
  computeAutoFitThemeForOnePage,
  hydrateResumeSectionFields,
  resolveResumeSectionConfig,
} from "@/lib/resume-sections";
import ResumePreviewCanvas from "@/components/resume/ResumePreviewCanvas";
import ResumeStyleSidebar from "@/components/resume-studio/ResumeStyleSidebar";
import {
  ResumeFormFields,
  type InlineAiAssistRequest,
} from "@/components/resume/ResumeFormFields";
import {
  Check,
  Download,
  Save,
  RotateCcw,
  Palette,
  FileText,
  Loader2,
  Info,
  X,
  PanelLeftClose,
  Pencil,
  AlertTriangle,
  Mail,
  Sparkles,
  Target,
  RefreshCw,
  Plus,
  Minimize2,
} from "lucide-react";

import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { useRealtimeJobs } from "@/components/providers/RealtimeJobsProvider";

pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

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

  // --- Viewer state ---
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>("content");
  const [viewMode, setViewMode] = useState<ViewMode>("preview");
  const [numPages, setNumPages] = useState<number | null>(null);
  const [pdfTimestamp, setPdfTimestamp] = useState<number>(() => Date.now());
  const [pdfError, setPdfError] = useState<string | null>(null);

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
  const [pageCount, setPageCount] = useState<number>(1);
  const [isSyncingPreview, setIsSyncingPreview] = useState<boolean>(false);
  const activePdfDataRef = useRef<Uint8Array | null>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);

  // --- Tailoring, Rescore & Inline AI Assistant state ---
  const [liveScore, setLiveScore] = useState<number | null>(
    initialJob?.resume_score ?? null,
  );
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
    setToast({
      message: `Applied "${preset.name}" to this resume's live view. Save to persist it here — your global default is untouched.`,
      type: "success",
    });
  };

  // --- Save: PATCH this customized resume only (content + theme snapshot) ---
  const handleSave = async () => {
    setIsSaving(true);
    setToast(null);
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

      setToast({
        message: "Saved! This tailored resume has been updated.",
        type: "success",
      });
    } catch (err: any) {
      setToast({
        message: err.message || "Failed to save changes",
        type: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // --- Rescore current live draft against the target JD ---
  const handleRescoreDraft = async () => {
    setIsRescoring(true);
    setToast(null);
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
      setToast({
        message: `Draft rescored: ${data.resume_score}/100 ATS match!`,
        type: "success",
      });
    } catch (err: any) {
      setToast({
        message: err.message || "Failed to rescore draft",
        type: "error",
      });
    } finally {
      setIsRescoring(false);
    }
  };

  // --- Regenerate tailored resume in-place with custom strategy preferences ---
  const handleRegenerateWithAi = async () => {
    setIsRegenerating(true);
    setToast(null);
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
      setToast({
        message: `Regenerated tailored resume (${typeof data.resume_score === "number" ? `ATS ${data.resume_score}/100` : "ready"})!`,
        type: "success",
      });
    } catch (err: any) {
      setToast({
        message: err.message || "Failed to regenerate resume",
        type: "error",
      });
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
    setToast(null);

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

      setToast({
        message: "AI polish applied to draft (Save Changes to persist).",
        type: "success",
      });
    } catch (err: any) {
      setToast({
        message: err.message || "AI polish failed",
        type: "error",
      });
    } finally {
      setAiAssistBusyKey(null);
    }
  };

  const handleResetToBaseline = () => {
    setFormData(JSON.parse(JSON.stringify(baselineFormDataRef.current)));
    setTheme(JSON.parse(JSON.stringify(baselineThemeRef.current)));
    setToast({
      message: "Reverted unsaved changes.",
      type: "success",
    });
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

          setToast({
            message: "✓ Downloaded PDF with current live edits!",
            type: "success",
          });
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

      setToast({
        message: "✓ Resume PDF downloaded successfully!",
        type: "success",
      });
    } catch (err: any) {
      console.error("Error downloading PDF:", err);
      setToast({
        message: err.message || "Error downloading PDF",
        type: "error",
      });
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

  // Escape closes the sidebar first (if open), then the viewer
  useEffect(() => {
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (showUnsavedDialog) {
        setShowUnsavedDialog(false);
      } else if (isSidebarOpen) {
        setIsSidebarOpen(false);
      } else {
        requestClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSidebarOpen, showUnsavedDialog, requestClose]);

  const onDocumentLoadSuccess = ({ numPages: next }: { numPages: number }) => {
    setNumPages(next);
    setPdfError(null);
  };

  const onDocumentLoadError = (error: Error) => {
    console.error("Failed to load PDF:", error);
    setPdfError(error.message);
  };

  const jobContext = (() => {
    const source = searchParams.get("source") || "";
    if (source.includes("top-matches")) return "Top Matches";
    if (source.includes("applied")) return "Applied";
    if (source.includes("tailored")) return "Tailored";
    if (source.includes("new")) return "New Jobs";
    return null;
  })();

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800">
      {/* Top Toolbar */}
      <div className="bg-white/80 dark:bg-gray-900/80 backdrop-blur-xl border-b border-white/20 dark:border-gray-700/50 py-3 px-4 sm:px-6 shadow-lg shrink-0">
        <div className="flex justify-between items-center gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* Sidebar Toggle — Prominent CTA when closed so users never miss tailoring controls */}
            <button
              type="button"
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              title={
                isSidebarOpen
                  ? "Hide editor panel"
                  : "Open editor to customize resume content, design, and job fit"
              }
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-200 shrink-0 cursor-pointer ${
                isSidebarOpen
                  ? "bg-blue-100 text-blue-700 hover:bg-blue-200/80 dark:bg-blue-900/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60"
                  : "bg-blue-600 text-white hover:bg-blue-700 shadow-sm shadow-blue-500/20"
              }`}
            >
              {isSidebarOpen ? (
                <>
                  <PanelLeftClose className="w-4 h-4" />
                  <span>Hide Editor</span>
                </>
              ) : (
                <>
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Resume</span>
                </>
              )}
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                  Tailored Resume
                </h1>
                {isDirty && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700 border border-amber-200 shrink-0">
                    Unsaved
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                {jobContext ? `${jobContext} • ` : ""}
                {isSidebarOpen
                  ? "Edits apply to this application only"
                  : "Click \"Edit Resume\" to customize content, design, or keywords for this application"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {liveScore !== null && (
              <span
                className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${
                  liveScore >= 80
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : liveScore >= 60
                      ? "bg-blue-50 text-blue-700 border-blue-200"
                      : "bg-amber-50 text-amber-700 border-amber-200"
                }`}
                title="Current ATS Fit Score"
              >
                <Target className="w-3.5 h-3.5" />
                <span>ATS {liveScore}%</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowRegenerateModal(true)}
              disabled={isRegenerating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl transition-all cursor-pointer disabled:opacity-50"
              title="Regenerate this tailored resume from your Master Resume with custom length & focus"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Regenerate AI</span>
            </button>

            {/* View mode switch: live preview vs true PDF */}
            <div className="hidden sm:flex rounded-lg bg-gray-100/80 dark:bg-gray-700/40 p-0.5 border border-gray-200 dark:border-gray-600/50">
              <button
                onClick={() => setViewMode("preview")}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${
                  viewMode === "preview"
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-gray-600 hover:text-gray-900 dark:text-gray-300"
                }`}
              >
                Live Preview
              </button>
              <button
                onClick={() => setViewMode("pdf")}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${
                  viewMode === "pdf"
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-gray-600 hover:text-gray-900 dark:text-gray-300"
                }`}
              >
                True PDF
              </button>
            </div>

            <button
              onClick={handleDownload}
              disabled={isDownloading}
              title="Download PDF"
              className="p-2 text-gray-700 dark:text-gray-200 hover:bg-gray-100/80 dark:hover:bg-gray-700/50 rounded-xl transition-all duration-200 disabled:opacity-50"
            >
              {isDownloading ? (
                <div className="w-5 h-5 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
              ) : (
                <Download className="w-5 h-5" />
              )}
            </button>

            <Link
              href={`/jobs/${jobId}/cover-letter?source=${encodeURIComponent(getSourcePath())}`}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-xl transition-all"
              title="Go to Cover Letter for this job"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Cover Letter</span>
            </Link>

            <button
              onClick={requestClose}
              className="px-4 py-2 bg-gray-200/80 dark:bg-gray-700/50 text-gray-800 dark:text-gray-200 rounded-xl hover:bg-gray-300/80 dark:hover:bg-gray-600/50 transition-all duration-200 font-medium text-sm"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden min-h-0">
        {/* EDITOR SIDEBAR (toggleable) */}
        {isSidebarOpen && (
          <div className="w-full lg:w-5/12 xl:w-5/12 flex-shrink-0 overflow-y-auto custom-scrollbar bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700/50">
            <div className="p-3 sm:p-4 space-y-4 pb-6">
              {/* Scoped-editing notice */}
              <div className="bg-violet-50/80 rounded-xl border border-violet-200 p-3 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-violet-600 shrink-0 mt-0.5" />
                <p className="text-xs text-violet-900 leading-relaxed">
                  You are editing the tailored resume for{" "}
                  <strong>this application only</strong>. Your master profile
                  and global style personas are never modified here.
                </p>
              </div>

              {/* Dual-Mode Tab Switcher */}
              <div className="sticky top-0 z-20 bg-gray-50/95 dark:bg-gray-900/95 backdrop-blur-md pt-1 pb-2">
                <div className="flex rounded-xl bg-gray-200/80 dark:bg-gray-700/60 p-1 border border-gray-300/80 dark:border-gray-600/60 shadow-xs">
                  <button
                    type="button"
                    onClick={() => setActiveTab("content")}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-lg transition-all ${
                      activeTab === "content"
                        ? "bg-white text-blue-700 shadow-sm dark:bg-gray-800 dark:text-blue-300"
                        : "text-gray-600 hover:text-gray-900 dark:text-gray-300"
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Resume Content</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("style")}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all ${
                      activeTab === "style"
                        ? "bg-white text-blue-700 shadow-sm dark:bg-gray-800 dark:text-blue-300"
                        : "text-gray-600 hover:text-gray-900 dark:text-gray-300"
                    }`}
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span>Design</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("fit")}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all ${
                      activeTab === "fit"
                        ? "bg-white text-blue-700 shadow-sm dark:bg-gray-800 dark:text-blue-300"
                        : "text-gray-600 hover:text-gray-900 dark:text-gray-300"
                    }`}
                  >
                    <Target className="w-3.5 h-3.5" />
                    <span>Job Fit &amp; Master</span>
                  </button>
                </div>
              </div>

              {/* TAB 1: CONTENT */}
              {activeTab === "content" && (
                <div className="space-y-4">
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
                </div>
              )}

              {/* TAB 2: DESIGN & STYLE (personas are read-only sources here) */}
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

              {/* TAB 3: JOB FIT HUD, AI RATIONALE & PULL FROM MASTER */}
              {activeTab === "fit" && (() => {
                const draftCorpus = JSON.stringify({
                  summary: formData.summary,
                  skills: formData.skills,
                  experience: (formData.experience || []).filter((e) => !e?.hidden),
                  projects: (formData.projects || []).filter((p) => !p?.hidden),
                  certifications: (formData.certifications || []).filter((c) => !c?.hidden),
                  custom_sections: formData.custom_sections || [],
                }).toLowerCase();

                const targetKeywords = Array.from(
                  new Set([
                    ...(initialJob?.score_breakdown?.matched_skills || []),
                    ...(initialJob?.score_breakdown?.skill_gaps || []),
                    ...(formData.curation_plan?.verified_bridge_keywords || []),
                  ]),
                ).filter(Boolean);

                const existingProjNames = new Set(
                  (formData.projects || []).map((p) => p.name.trim().toLowerCase()),
                );
                const missingMasterProjects = (masterResume?.projects || []).filter(
                  (p) => !existingProjNames.has(p.name.trim().toLowerCase()),
                );

                const existingExpKeys = new Set(
                  (formData.experience || []).map(
                    (e) =>
                      `${e.company.trim().toLowerCase()}::${e.job_title.trim().toLowerCase()}`,
                  ),
                );
                const missingMasterExp = (masterResume?.experience || []).filter(
                  (e) =>
                    !existingExpKeys.has(
                      `${e.company.trim().toLowerCase()}::${e.job_title.trim().toLowerCase()}`,
                    ),
                );

                const existingCustomIds = new Set(
                  (formData.custom_sections || []).map((c) => c.id),
                );
                const missingMasterCustom = (
                  masterResume?.custom_sections || []
                ).filter((c) => !existingCustomIds.has(c.id));

                const { sectionOrder: currentOrder } =
                  resolveResumeSectionConfig(formData);

                return (
                  <div className="space-y-4">
                    {/* Live ATS Score & Rescore */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            ATS Match Score
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {initialJob
                              ? `${initialJob.job_title} at ${initialJob.company}`
                              : "Score your current live draft against the JD"}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleRescoreDraft}
                          disabled={isRescoring}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl shadow-2xs transition-colors cursor-pointer"
                        >
                          {isRescoring ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>{isRescoring ? "Scoring..." : "Rescore Draft"}</span>
                        </button>
                      </div>

                      {liveScore !== null && (
                        <div className="flex items-center gap-3 pt-1">
                          <div className="text-2xl font-extrabold text-slate-900">
                            {liveScore}%
                          </div>
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                liveScore >= 80
                                  ? "bg-emerald-500"
                                  : liveScore >= 60
                                    ? "bg-blue-500"
                                    : "bg-amber-500"
                              }`}
                              style={{ width: `${Math.min(100, Math.max(0, liveScore))}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Live Keyword Coverage */}
                    {targetKeywords.length > 0 && (
                      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
                        <div className="text-xs font-bold text-slate-900">
                          Live Draft Keyword Coverage
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {targetKeywords.map((kw) => {
                            const present = draftCorpus.includes(kw.toLowerCase());
                            return (
                              <span
                                key={kw}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                                  present
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-slate-50 text-slate-500 border-slate-200"
                                }`}
                              >
                                {present ? "✓" : "○"} {kw}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Stage 1 AI Rationale */}
                    {formData.curation_plan && (
                      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2 text-xs">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                          <span>AI Strategy Rationale</span>
                        </div>
                        <p className="text-slate-600 leading-relaxed">
                          <strong className="text-slate-800">Identity Anchor:</strong>{" "}
                          {formData.curation_plan.verified_primary_identity}
                        </p>
                        <p className="text-slate-600 leading-relaxed">
                          <strong className="text-slate-800">Bridge Pitch:</strong>{" "}
                          {formData.curation_plan.strategy_summary}
                        </p>
                        {formData.curation_plan.missing_skills_acknowledged
                          ?.length > 0 && (
                          <div className="pt-1">
                            <span className="font-semibold text-rose-700">
                              Guarded Missing Skills (excluded):{" "}
                            </span>
                            <span className="text-slate-500">
                              {formData.curation_plan.missing_skills_acknowledged.join(
                                ", ",
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Pull Omitted Items from Master Resume */}
                    {masterResume && (
                      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3 text-xs">
                        <div>
                          <div className="font-bold text-slate-900">
                            Pull from Master Resume
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Import roles, projects, or custom sections from your Master Vault that were omitted in this draft.
                          </p>
                        </div>

                        {missingMasterExp.length === 0 &&
                        missingMasterProjects.length === 0 &&
                        missingMasterCustom.length === 0 ? (
                          <div className="text-[11px] text-slate-400 italic">
                            All Master Resume roles, projects, and custom sections are already in this draft.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {missingMasterExp.map((exp, idx) => (
                              <div
                                key={`m-exp-${idx}`}
                                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-800 truncate">
                                    Role: {exp.job_title}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate">
                                    {exp.company}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    addArrayItem("experience", {
                                      ...exp,
                                      hidden: false,
                                    });
                                    setToast({
                                      message: `Imported "${exp.job_title}" from Master Resume.`,
                                      type: "success",
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 rounded-lg shrink-0 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" /> Pull
                                </button>
                              </div>
                            ))}

                            {missingMasterProjects.map((proj, idx) => (
                              <div
                                key={`m-proj-${idx}`}
                                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-800 truncate">
                                    Project: {proj.name}
                                  </div>
                                  {proj.role && (
                                    <div className="text-[11px] text-slate-500 truncate">
                                      {proj.role}
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    addArrayItem("projects", {
                                      ...proj,
                                      hidden: false,
                                    });
                                    setToast({
                                      message: `Imported project "${proj.name}" from Master Resume.`,
                                      type: "success",
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 rounded-lg shrink-0 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" /> Pull
                                </button>
                              </div>
                            ))}

                            {missingMasterCustom.map((cs) => (
                              <div
                                key={`m-cs-${cs.id}`}
                                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-800 truncate">
                                    Custom: {cs.title}
                                  </div>
                                  <div className="text-[11px] text-slate-500 capitalize">
                                    {cs.layout}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateField("custom_sections", [
                                      ...(formData.custom_sections || []),
                                      cs,
                                    ]);
                                    if (!currentOrder.includes(cs.id)) {
                                      updateField("section_order", [
                                        ...currentOrder,
                                        cs.id,
                                      ]);
                                    }
                                    setToast({
                                      message: `Imported "${cs.title}" from Master Resume.`,
                                      type: "success",
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 rounded-lg shrink-0 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" /> Pull
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Sticky Action Footer */}
              <div className="sticky bottom-0 z-20 pt-3 pb-1 -mx-1 px-1 bg-gradient-to-t from-gray-50 via-gray-50/95 to-transparent dark:from-gray-900 dark:via-gray-900/95">
                <div className="p-2.5 rounded-2xl bg-white/95 dark:bg-gray-800/95 backdrop-blur-md border border-gray-200 dark:border-gray-700 shadow-lg flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetToBaseline}
                    disabled={isSaving || !isDirty}
                    className="py-2.5 px-3 text-xs font-semibold text-gray-700 hover:text-gray-900 dark:text-gray-200 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 border border-gray-200 dark:border-gray-600 rounded-xl transition-all flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                    title="Undo unsaved changes since last save"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-gray-500" />
                    <span>Reset</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSaving || !isDirty}
                    onClick={handleSave}
                    className="flex-1 py-2.5 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-xl shadow-md transition-all flex items-center justify-center gap-2"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Changes</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* DOCUMENT AREA */}
        <div className="flex-1 overflow-hidden flex flex-col min-w-0">
          {viewMode === "preview" ? (
            <>
              {/* Canvas header with page-fit indicator */}
              <div className="bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-b border-gray-200 dark:border-gray-700 p-3 shadow-xs flex items-center justify-between shrink-0 z-10">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-full transition-colors ${
                      isSyncingPreview
                        ? "bg-amber-400 animate-ping"
                        : "bg-emerald-500"
                    }`}
                  />
                  <span className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                    Live Interactive Preview
                  </span>
                  <div
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border transition-all ${
                      pageCount === 1
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : pageCount === 2
                        ? "bg-blue-50 text-blue-700 border-blue-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                    }`}
                  >
                    {pageCount === 1
                      ? "Length: 1 Page (ATS Optimal)"
                      : pageCount === 2
                      ? "Length: 2 Pages (ATS Standard)"
                      : `Length: ${pageCount} Pages (Target: 1-2 Pages)`}
                  </div>
                  {pageCount > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = computeAutoFitThemeForOnePage(theme);
                        if (res.changed) {
                          setTheme(res.nextTheme);
                          setToast({
                            message: `Auto-Fit applied: ${res.summary}`,
                            type: "success",
                          });
                        } else {
                          setToast({
                            message: res.summary,
                            type: "error",
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors cursor-pointer"
                      title="Tighten margins, line spacing, or font scale to help fit on 1 page"
                    >
                      <Minimize2 className="w-3 h-3" />
                      <span>Auto-Fit 1 Page</span>
                    </button>
                  )}
                  {isSyncingPreview && (
                    <div className="flex items-center gap-1 text-[10px] text-gray-400 font-medium animate-pulse">
                      <Loader2 className="w-3 h-3 animate-spin text-blue-500" />
                      <span>Syncing...</span>
                    </div>
                  )}
                </div>
                {isDirty && (
                  <span className="text-[11px] text-amber-600 font-medium">
                    Preview shows unsaved edits
                  </span>
                )}
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 flex flex-col items-center w-full">
                <ResumePreviewCanvas
                  ref={paperRef}
                  resume={formData}
                  theme={theme}
                  onPageCountChange={setPageCount}
                  onSyncingChange={setIsSyncingPreview}
                  onPdfReady={(data) => {
                    activePdfDataRef.current = data;
                  }}
                />
                <div className="pb-4 mt-4 text-[10px] text-gray-400 select-none">
                  — End of Preview Document —
                </div>
              </div>
            </>
          ) : (
            /* True PDF verification view (server-rendered PDFKit output) */
            <div className="flex-1 overflow-auto custom-scrollbar p-4 sm:p-6 flex flex-col items-center bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800">
              {pdfError ? (
                <div className="max-w-lg p-8 bg-white/90 dark:bg-gray-900/90 rounded-2xl shadow-2xl border border-red-200 text-center">
                  <AlertTriangle className="w-10 h-10 text-red-500 mx-auto mb-3" />
                  <p className="text-gray-800 dark:text-gray-200 font-medium">
                    Failed to load PDF: {pdfError}
                  </p>
                </div>
              ) : (
                <div className="bg-white rounded-lg shadow-2xl p-2">
                  <Document
                    file={pdfUrl}
                    onLoadSuccess={onDocumentLoadSuccess}
                    onLoadError={onDocumentLoadError}
                    loading={
                      <div className="flex flex-col items-center p-12">
                        <div className="w-12 h-12 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
                        <p className="mt-3 text-sm text-gray-500">
                          Rendering true PDF...
                        </p>
                      </div>
                    }
                  >
                    {Array.from({ length: numPages || 0 }, (_, i) => (
                      <Page
                        key={`pdf_page_${i + 1}_${pdfTimestamp}`}
                        pageNumber={i + 1}
                        className="mb-4 rounded shadow"
                      />
                    ))}
                  </Document>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Regenerate with AI Modal */}
      {showRegenerateModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 p-6 max-w-lg w-full space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  <span>Regenerate Tailored Resume with AI</span>
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Rebuild this resume fresh from your Master Career Vault using your chosen length, tone, and guidance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isRegenerating && setShowRegenerateModal(false)}
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Target Length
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
                  className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                >
                  <option value="1_page">Strict 1-Page (High Impact)</option>
                  <option value="2_page">Balanced 2-Page (Standard)</option>
                  <option value="auto">Auto (1–2 Pages)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Focus &amp; Tone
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
                  className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                >
                  {TAILORING_TONE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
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
                className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isRegenerating}
                onClick={() => setShowRegenerateModal(false)}
                className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isRegenerating}
                onClick={handleRegenerateWithAi}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-xl shadow-xs cursor-pointer"
              >
                {isRegenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Regenerating...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Regenerate Resume</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved changes dialog */}
      {showUnsavedDialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 p-6 max-w-md w-full">
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h2 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  Unsaved changes
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                  You have unsaved edits to this tailored resume. Closing now
                  will discard them.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 mt-5">
              <button
                onClick={() => setShowUnsavedDialog(false)}
                className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 rounded-xl transition-colors"
              >
                Keep editing
              </button>
              <button
                onClick={handleSave}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                Save &amp; close
              </button>
              <button
                onClick={confirmClose}
                className="px-4 py-2 text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition-colors"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-[70] p-3 rounded-xl flex items-center justify-between text-xs sm:text-sm shadow-lg transition-all ${
            toast.type === "success"
              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
              : "bg-red-50 text-red-800 border border-red-200"
          }`}
        >
          <span className="font-medium">{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-4 opacity-60 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
