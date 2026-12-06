"use client";

import { useState, useRef, useEffect } from "react";
import {
  Resume,
  ResumeThemeConfig,
  ResumeStyleSetting,
  TailoringPreferences,
} from "@/types";
import { DEFAULT_THEME_CONFIG } from "@/lib/resume-presets";
import {
  DEFAULT_TAILORING_PREFERENCES,
  TAILORING_TONE_OPTIONS,
  computeAutoFitThemeForOnePage,
  hydrateResumeSectionFields,
} from "@/lib/resume-sections";
import {
  ONE_PAGE_TOLERANCE_PX,
} from "@/lib/resume-preview";
import { ResumeFormFields } from "@/components/resume/ResumeFormFields";
import ResumePreviewCanvas from "@/components/resume/ResumePreviewCanvas";
import ResumeStyleSidebar from "./ResumeStyleSidebar";
import {
  Download,
  Save,
  RotateCcw,
  Palette,
  FileText,
  Loader2,
  Info,
  Columns,
  Edit3,
  Eye,
  ZoomIn,
  ZoomOut,
  Minimize2,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";

interface ResumeStudioClientProps {
  initialBaseResume: Resume | null;
  initialThemeConfig: ResumeThemeConfig;
  initialSavedSettings?: ResumeStyleSetting[];
  defaultTab?: "content" | "style";
}

// Fallback sample resume data if the user's base resume is not populated yet
const SAMPLE_RESUME_DATA: Resume = {
  id: "sample",
  name: "Alex Morgan",
  email: "alex.morgan@example.com",
  phone: "+65 9123 4567",
  location: "Singapore",
  created_at: "",
  parsed_at: "",
  summary:
    "Senior Full-Stack Software Engineer with 7+ years of experience architecting resilient cloud services, high-throughput distributed systems, and modern web applications. Proven track record leading agile engineering teams and scaling mission-critical platforms.",
  skills: [
    "TypeScript",
    "React / Next.js",
    "Python",
    "Node.js",
    "PostgreSQL",
    "Docker & Kubernetes",
    "AWS Cloud Services",
    "REST & GraphQL APIs",
    "System Architecture",
    "CI/CD Pipelines",
    "Tailwind CSS",
    "Microservices",
  ],
  experience: [
    {
      job_title: "Lead Full-Stack Engineer",
      company: "Nexus Cloud Solutions",
      location: "Singapore",
      start_date: "2022",
      end_date: "Present",
      description:
        "- Architected scalable microservices supporting 2M+ active monthly users.\n- Led migration from monolithic architecture to serverless microservices, cutting infrastructure costs by 34%.\n- Mentored 8 junior and mid-level engineers in production-grade code reviews and testing standards.",
    },
    {
      job_title: "Software Engineer",
      company: "Apex Digital Systems",
      location: "Singapore",
      start_date: "2019",
      end_date: "2022",
      description:
        "- Developed high-performance frontend interfaces with React, Next.js, and TypeScript.\n- Designed real-time data streaming pipelines with Redis and PostgreSQL, achieving sub-50ms latency.",
    },
  ],
  education: [
    {
      degree: "Bachelor of Science",
      field_of_study: "Computer Science",
      institution: "National University of Singapore (NUS)",
      start_year: "2015",
      end_year: "2019",
    },
  ],
  projects: [
    {
      name: "Distributed Task Scheduler",
      technologies: ["Go", "Redis", "gRPC", "Docker"],
      description:
        "Engineered an open-source fault-tolerant task queue handling over 50,000 asynchronous jobs per second.",
    },
  ],
  certifications: [
    {
      name: "AWS Certified Solutions Architect – Associate",
      issuer: "Amazon Web Services",
      year: "2023",
    },
  ],
  languages: ["English (Native)", "Mandarin (Professional)"],
  links: {
    linkedin: "linkedin.com/in/alexmorgan",
    github: "github.com/alexmorgan",
    portfolio: "alexmorgan.dev",
  },
};

export default function ResumeStudioClient({
  initialBaseResume,
  initialThemeConfig,
  initialSavedSettings,
  defaultTab = "content",
}: ResumeStudioClientProps) {
  // Tab Mode: Content editing vs Design & Style
  const [activeTab, setActiveTab] = useState<"content" | "style">(defaultTab);

  // Content state (Base Resume)
  const initialHydratedResume = hydrateResumeSectionFields(
    initialBaseResume?.name ? initialBaseResume : SAMPLE_RESUME_DATA,
    initialThemeConfig
  );
  const [formData, setFormData] = useState<Resume>(initialHydratedResume);

  // Style state
  const [theme, setTheme] = useState<ResumeThemeConfig>(initialThemeConfig);
  const [savedPresets, setSavedPresets] = useState<ResumeStyleSetting[]>(
    initialSavedSettings || []
  );

  // Selected persona state (which persona is currently selected and showing in Live View)
  const initialActive = (initialSavedSettings || []).find((p) => p.is_active);
  const [selectedPersonaId, setSelectedPersonaId] = useState<string | null>(
    initialActive?.id || initialSavedSettings?.[0]?.id || null
  );

  // Baselines for undoing unsaved changes (Reset)
  const baselineThemeRef = useRef<ResumeThemeConfig>(
    JSON.parse(JSON.stringify(initialActive?.theme_config || initialThemeConfig))
  );
  const baselineFormDataRef = useRef<Resume>(
    JSON.parse(JSON.stringify(initialHydratedResume))
  );

  const [isSavingPreset, setIsSavingPreset] = useState(false);

  const selectedPersona = savedPresets.find((p) => p.id === selectedPersonaId);

  // UI status
  const [viewMode, setViewMode] = useState<"split" | "editor" | "preview">("split");
  const [showAiDefaultsModal, setShowAiDefaultsModal] = useState(false);
  const [draftAiPrefs, setDraftAiPrefs] = useState<TailoringPreferences>(
    DEFAULT_TAILORING_PREFERENCES
  );
  const [isSavingAiDefaults, setIsSavingAiDefaults] = useState(false);
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [pageCount, setPageCount] = useState<number>(1);
  const [isSyncingPreview, setIsSyncingPreview] = useState<boolean>(false);
  const [previewScale, setPreviewScale] = useState<number>(1.0);
  const activePdfDataRef = useRef<Uint8Array | null>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  // Sync internal state if initialBaseResume updates asynchronously
  useEffect(() => {
    if (initialBaseResume?.name) {
      setFormData(initialBaseResume);
      baselineFormDataRef.current = JSON.parse(JSON.stringify(initialBaseResume));
    }
  }, [initialBaseResume]);

  // Sync theme if initialThemeConfig updates
  useEffect(() => {
    if (initialThemeConfig) {
      setTheme(initialThemeConfig);
      baselineThemeRef.current = JSON.parse(JSON.stringify(initialThemeConfig));
    }
  }, [initialThemeConfig]);

  // Sync presets if initialSavedSettings updates
  useEffect(() => {
    if (initialSavedSettings && initialSavedSettings.length > 0) {
      setSavedPresets(initialSavedSettings);
      const active = initialSavedSettings.find((p) => p.is_active);
      setSelectedPersonaId(active?.id || initialSavedSettings[0]?.id || null);
    }
  }, [initialSavedSettings]);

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

  const updateLinkField = (field: keyof Resume["links"], value: string) => {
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

  // --- Persona Handlers (global style settings) ---
  const handleSelectPersona = (preset: ResumeStyleSetting) => {
    setSelectedPersonaId(preset.id || null);
    const cloned = JSON.parse(
      JSON.stringify(preset.theme_config || DEFAULT_THEME_CONFIG)
    );
    setTheme(cloned);
    // Selecting a persona only changes the Live View; the save baseline is
    // updated so "Reset Changes" reverts to this persona, not the old one.
    baselineThemeRef.current = JSON.parse(JSON.stringify(cloned));
  };

  const handleActivatePersona = async (presetRecord: ResumeStyleSetting) => {
    if (!presetRecord.id) return;
    try {
      const res = await fetch("/api/resume-style", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "activate", id: presetRecord.id }),
      });
      if (res.ok) {
        setSavedPresets((prev) =>
          prev.map((p) => ({
            ...p,
            is_active: p.id === presetRecord.id,
          }))
        );
        setToast({
          message: `✓ Persona "${presetRecord.name}" is now the active default!`,
          type: "success",
        });
      }
    } catch {
      setToast({ message: "Failed to switch active persona", type: "error" });
    }
  };

  const handleSaveAsNewPreset = async (name: string) => {
    const finalName =
      name ||
      (theme.preset === "custom" ? "Custom Persona" : `${theme.preset} Persona`);
    setIsSavingPreset(true);
    try {
      const res = await fetch("/api/resume-style", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          themeConfig: theme,
          name: finalName,
          makeActive: savedPresets.length === 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save persona");

      if (data.record) {
        const newRecord: ResumeStyleSetting = data.record;
        setSavedPresets((prev) => [newRecord, ...prev]);
        setSelectedPersonaId(newRecord.id || null);
        baselineThemeRef.current = JSON.parse(JSON.stringify(newRecord.theme_config));
        setToast({
          message: `Saved and selected new persona "${finalName}"!`,
          type: "success",
        });
      }
    } catch (err: any) {
      setToast({
        message: err.message || "Failed to save new persona",
        type: "error",
      });
    } finally {
      setIsSavingPreset(false);
    }
  };

  const handleDeleteSavedPreset = async (id: string, name: string) => {
    try {
      const res = await fetch("/api/resume-style", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id }),
      });
      if (res.ok) {
        setSavedPresets((prev) => prev.filter((p) => p.id !== id));
        if (selectedPersonaId === id) {
          const remaining = savedPresets.filter((p) => p.id !== id);
          if (remaining.length > 0) {
            setSelectedPersonaId(remaining[0].id || null);
            setTheme(remaining[0].theme_config);
            baselineThemeRef.current = JSON.parse(
              JSON.stringify(remaining[0].theme_config)
            );
          } else {
            setSelectedPersonaId(null);
          }
        }
        setToast({
          message: `Deleted persona "${name}".`,
          type: "success",
        });
      }
    } catch {
      setToast({ message: "Failed to delete persona", type: "error" });
    }
  };

  // --- Reset Handler: Reverts unsaved changes back to the selected persona and baseline profile ---
  const handleResetToBaseline = () => {
    // Revert style to baseline for the selected persona
    setTheme(JSON.parse(JSON.stringify(baselineThemeRef.current)));
    // Revert form data to baseline
    setFormData(JSON.parse(JSON.stringify(baselineFormDataRef.current)));

    const personaName =
      savedPresets.find((p) => p.id === selectedPersonaId)?.name ||
      (theme.preset !== "custom" ? theme.preset : "your saved style");
    setToast({
      message: `Reverted unsaved changes. Style restored to "${personaName}" and content restored to your last saved profile.`,
      type: "success",
    });
  };

  // --- UNIFIED SAVE: Saves BOTH base resume content AND style settings ---
  // Style is saved specifically to the SELECTED persona!
  const handleSaveAll = async () => {
    setIsSavingAll(true);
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

      // 1. Content Save (global master resume)
      const contentPromise = fetch("/api/base-resume", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cleanData),
      });

      // 2. Style Save (saved to the SELECTED persona)
      let stylePromise: Promise<Response>;
      const selectedPersona = savedPresets.find(
        (p) => p.id === selectedPersonaId
      );

      if (selectedPersonaId && selectedPersona) {
        stylePromise = fetch("/api/resume-style", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update",
            id: selectedPersonaId,
            themeConfig: theme,
            name: selectedPersona.name,
          }),
        });
      } else {
        stylePromise = fetch("/api/resume-style", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "save",
            themeConfig: theme,
            name:
              theme.preset === "custom"
                ? "Custom Persona"
                : `${theme.preset} Persona`,
            makeActive: savedPresets.length === 0,
          }),
        });
      }

      const [resContent, resStyle] = await Promise.all([
        contentPromise,
        stylePromise,
      ]);

      if (!resContent.ok) {
        const err = await resContent.json().catch(() => null);
        throw new Error(err?.error || "Failed to save base resume content");
      }
      if (!resStyle.ok) {
        const err = await resStyle.json().catch(() => null);
        throw new Error(err?.error || "Failed to save persona style settings");
      }

      const styleData = await resStyle.json();

      // Update baselines
      baselineFormDataRef.current = JSON.parse(JSON.stringify(formData));
      baselineThemeRef.current = JSON.parse(JSON.stringify(theme));

      if (styleData.record) {
        const updatedRecord: ResumeStyleSetting = styleData.record;
        setSavedPresets((prev) => {
          const index = prev.findIndex((p) => p.id === updatedRecord.id);
          if (index >= 0) {
            const next = [...prev];
            next[index] = updatedRecord;
            return next;
          }
          return [updatedRecord, ...prev];
        });
        if (!selectedPersonaId && updatedRecord.id) {
          setSelectedPersonaId(updatedRecord.id);
        }
      }

      const targetPersonaName = selectedPersona?.name || "Selected Persona";
      setToast({
        message: `Saved all changes! Profile content updated, and design saved to "${targetPersonaName}".`,
        type: "success",
      });
    } catch (err: any) {
      setToast({
        message: err.message || "Failed to save changes",
        type: "error",
      });
    } finally {
      setIsSavingAll(false);
    }
  };

  // --- Download PDF with current content + current style ---
  const handleDownloadPdf = async () => {
    setIsDownloading(true);
    try {
      const fileName = `${formData.name?.trim().replace(/\s+/g, "_") || "Resume"}.pdf`;

      // Instant download from currently compiled in-memory PDF bytes (if valid and non-empty)
      if (activePdfDataRef.current && activePdfDataRef.current.byteLength > 0) {
        const blob = new Blob([activePdfDataRef.current.slice() as any], {
          type: "application/pdf",
        });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 1000);

          setToast({
            message: "✓ Resume PDF downloaded successfully (exact match with preview)!",
            type: "success",
          });
          return;
        }
      }

      // Fallback: Fetch fresh compiled PDF directly from the server endpoint
      const { id, created_at, parsed_at, last_updated, resume_link, ...cleanData } =
        formData;

      const res = await fetch("/api/generate-resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeData: cleanData,
          styleConfig: theme,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to compile PDF");
      }

      const blob = await res.blob();
      if (!blob || blob.size === 0) {
        throw new Error("Generated PDF is empty");
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      setToast({
        message: "✓ Resume PDF generated and downloaded successfully!",
        type: "success",
      });
    } catch (err: any) {
      console.error("Error downloading PDF:", err);
      setToast({
        message: err.message || "Error generating PDF",
        type: "error",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const openAiDefaultsModal = () => {
    setDraftAiPrefs({
      ...DEFAULT_TAILORING_PREFERENCES,
      ...(formData.tailoring_preferences || {}),
    });
    setShowAiDefaultsModal(true);
  };

  const handleSaveAiDefaults = async () => {
    setIsSavingAiDefaults(true);
    setToast(null);
    try {
      // Persist against the saved baseline record so half-finished form edits aren't silently committed
      const sourceRecord =
        baselineFormDataRef.current?.id && baselineFormDataRef.current.id !== "sample"
          ? baselineFormDataRef.current
          : formData;
      const {
        id: _id,
        created_at: _createdAt,
        parsed_at: _parsedAt,
        last_updated: _lastUpdated,
        resume_link: _resumeLink,
        ...cleanBaseline
      } = sourceRecord;

      const nextPayload = {
        ...cleanBaseline,
        tailoring_preferences: draftAiPrefs,
      };

      const res = await fetch("/api/base-resume", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextPayload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || "Failed to save AI tailoring defaults");
      }

      setFormData((prev) => ({ ...prev, tailoring_preferences: draftAiPrefs }));
      baselineFormDataRef.current = {
        ...baselineFormDataRef.current,
        tailoring_preferences: draftAiPrefs,
      };
      setShowAiDefaultsModal(false);
      setToast({
        message: "Saved Default AI Tailoring Preferences for future tailored resumes.",
        type: "success",
      });
    } catch (err: any) {
      setToast({
        message: err?.message || "Failed to save AI tailoring defaults",
        type: "error",
      });
    } finally {
      setIsSavingAiDefaults(false);
    }
  };

  const activeAiPrefs: TailoringPreferences = {
    ...DEFAULT_TAILORING_PREFERENCES,
    ...(formData.tailoring_preferences || {}),
  };
  const aiPrefsBadge = `${
    activeAiPrefs.target_length === "1_page"
      ? "1-Page"
      : activeAiPrefs.target_length === "auto"
        ? "Auto"
        : "2-Page"
  } • ${
    TAILORING_TONE_OPTIONS.find((t) => t.id === activeAiPrefs.focus_tone)?.label ||
    "Balanced"
  }`;

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Toast Alert */}
      {toast && (
        <div
          className={`shrink-0 mb-2 p-3 rounded-xl flex items-center justify-between text-xs sm:text-sm shadow-sm transition-all ${
            toast.type === "success"
              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
              : "bg-red-50 text-red-800 border border-red-200"
          }`}
        >
          <span className="font-medium">{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            className="text-xs font-semibold underline ml-4 hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Controls Bar: Tabs, View Modes & Quick Actions */}
      <div className="shrink-0 mb-3 flex flex-wrap items-center justify-between gap-3 bg-white p-2.5 sm:px-4 rounded-2xl border border-gray-200/90 shadow-xs">
        {/* Left: Tab Switcher */}
        <div className="flex rounded-xl bg-gray-100 p-1 border border-gray-200/80 shadow-xs">
          <button
            type="button"
            onClick={() => {
              setActiveTab("content");
              if (viewMode === "preview") setViewMode("split");
            }}
            className={`flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              activeTab === "content"
                ? "bg-white text-blue-700 shadow-xs"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Resume Content</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("style");
              if (viewMode === "editor") setViewMode("split");
            }}
            className={`flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              activeTab === "style"
                ? "bg-white text-blue-700 shadow-xs"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Design &amp; Style</span>
          </button>
        </div>

        {/* Center: Layout View Mode Toggle */}
        <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl border border-gray-200/80 shadow-xs">
          <button
            type="button"
            onClick={() => setViewMode("editor")}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              viewMode === "editor"
                ? "bg-white text-blue-700 shadow-xs"
                : "text-gray-600 hover:text-gray-900"
            }`}
            title="Focus on editing with maximum width and zero distraction"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Editor Focus (Wide)</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("split")}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              viewMode === "split"
                ? "bg-white text-blue-700 shadow-xs"
                : "text-gray-600 hover:text-gray-900"
            }`}
            title="Split view (50% Editor / 50% Live Preview)"
          >
            <Columns className="w-3.5 h-3.5" />
            <span>Split 50/50</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("preview")}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              viewMode === "preview"
                ? "bg-white text-blue-700 shadow-xs"
                : "text-gray-600 hover:text-gray-900"
            }`}
            title="Expand live preview to full width"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview Only</span>
          </button>
        </div>

        {/* Right: AI Tailoring Defaults & Download PDF */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openAiDefaultsModal}
            className="flex items-center gap-1.5 py-1.5 px-3 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg shadow-xs transition-all cursor-pointer"
            title="Configure Default AI Tailoring Preferences (Target Length, Tone & Guidance)"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>AI Defaults</span>
            <span className="hidden xl:inline-block ml-0.5 px-1.5 py-0.5 rounded bg-white/80 text-[10px] font-medium text-purple-600 border border-purple-200/70">
              {aiPrefsBadge}
            </span>
          </button>

          <button
            type="button"
            disabled={isDownloading}
            onClick={handleDownloadPdf}
            className="flex py-1.5 px-3.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-lg shadow-xs transition-all items-center gap-1.5 cursor-pointer"
            title="Download ATS-compliant PDF matching current preview"
          >
            {isDownloading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      {/* Split Pane: Left controls and Right preview */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch lg:overflow-hidden">
        {/* LEFT COLUMN: Dual-Mode Sidebar */}
        <div
          className={`${
            viewMode === "preview"
              ? "hidden"
              : viewMode === "editor"
              ? "lg:col-span-12 max-w-5xl mx-auto w-full"
              : "lg:col-span-6 xl:col-span-7"
          } lg:h-full flex flex-col min-h-0 bg-slate-100/70 rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden`}
        >
          {/* Scrollable Form Content */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3.5 sm:p-5 space-y-4">
            {/* TAB 1: RESUME CONTENT MODE */}
            {activeTab === "content" && (
              <ResumeFormFields
                formData={formData}
                updateField={updateField}
                updateNestedField={updateNestedField}
                updateLinkField={updateLinkField}
                addArrayItem={addArrayItem}
                removeArrayItem={removeArrayItem}
                moveArrayItem={moveArrayItem}
                editorMode="master"
              />
            )}

            {/* TAB 2: DESIGN & STYLE MODE */}
            {activeTab === "style" && (
              <ResumeStyleSidebar
                theme={theme}
                onThemeChange={setTheme}
                savedPresets={savedPresets}
                selectedPersonaId={selectedPersonaId}
                onSelectPersona={handleSelectPersona}
                onActivatePersona={handleActivatePersona}
                onDeletePersona={handleDeleteSavedPreset}
                onSaveAsNewPersona={handleSaveAsNewPreset}
                isSavingPersona={isSavingPreset}
                showPersonaManagement={true}
              />
            )}
          </div>

          {/* Pinned Bottom Action Dock (ALWAYS at the EXACT BOTTOM of the editor panel) */}
          <div className="shrink-0 p-3 sm:px-5 bg-white border-t border-slate-200 shadow-sm flex items-center justify-between gap-3 z-10">
            <button
              type="button"
              onClick={handleResetToBaseline}
              disabled={isSavingAll}
              className="py-2 px-3.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 border border-slate-200 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
              title="Undo unsaved changes since last save"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              <span>Reset Changes</span>
            </button>

            <button
              type="button"
              disabled={isSavingAll}
              onClick={handleSaveAll}
              className="py-2 px-5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-xl shadow-xs transition-all flex items-center gap-2 cursor-pointer"
            >
              {isSavingAll ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving All Changes...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Save All Changes</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: Live Document Canvas Viewport */}
        <div
          className={`${
            viewMode === "editor"
              ? "hidden"
              : viewMode === "preview"
              ? "lg:col-span-12"
              : "lg:col-span-6 xl:col-span-5"
          } lg:h-full flex flex-col bg-slate-200/80 rounded-2xl border border-slate-300/80 shadow-inner overflow-hidden min-h-0`}
        >
          {/* Pinned Canvas Header */}
          <div className="bg-white/95 backdrop-blur-md border-b border-gray-200 p-3 shadow-xs flex items-center justify-between shrink-0 z-20">
            <div className="flex items-center gap-2.5">
              <span
                className={`w-2.5 h-2.5 rounded-full transition-colors ${
                  isSyncingPreview ? "bg-amber-400 animate-ping" : "bg-emerald-500"
                }`}
              />
              <span className="text-xs font-semibold text-gray-800">
                Live ATS Preview
              </span>
              <div className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold border bg-slate-100 text-slate-700 border-slate-200 shadow-xs">
                Master Vault &bull; {pageCount} {pageCount === 1 ? "Page" : "Pages"}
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

            <div className="flex items-center gap-2">
              {/* Zoom Controls */}
              <div className="hidden sm:flex items-center gap-1 bg-gray-100 rounded-lg p-0.5 border border-gray-200">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewScale((s) => Math.max(0.7, Number((s - 0.1).toFixed(1))))
                  }
                  disabled={previewScale <= 0.7}
                  className="p-1 text-gray-600 hover:text-gray-900 disabled:opacity-40 transition-opacity"
                  title="Zoom Out"
                >
                  <ZoomOut size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewScale(1.0)}
                  className="px-1.5 py-0.5 text-[10px] font-semibold text-gray-700 hover:text-gray-900 transition-colors"
                  title="Reset to 100%"
                >
                  {Math.round(previewScale * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPreviewScale((s) => Math.min(1.3, Number((s + 0.1).toFixed(1))))
                  }
                  disabled={previewScale >= 1.3}
                  className="p-1 text-gray-600 hover:text-gray-900 disabled:opacity-40 transition-opacity"
                  title="Zoom In"
                >
                  <ZoomIn size={13} />
                </button>
              </div>

              {viewMode === "preview" && (
                <button
                  type="button"
                  onClick={() => setViewMode("split")}
                  className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <Columns size={13} />
                  <span>Exit Fullscreen</span>
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Canvas Viewport */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 flex flex-col items-center w-full">
            <ResumePreviewCanvas
              ref={paperRef}
              resume={formData}
              theme={theme}
              scale={previewScale}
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
        </div>
      </div>

      {/* Default AI Tailoring Preferences Modal */}
      {showAiDefaultsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-defaults-modal-title"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-purple-50/80 to-indigo-50/50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-purple-100 text-purple-700">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3
                    id="ai-defaults-modal-title"
                    className="text-sm font-bold text-gray-900"
                  >
                    Default AI Tailoring Preferences
                  </h3>
                  <p className="text-[11px] text-gray-500">
                    Guides automated &amp; 1-click resume generation from your Master Resume
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAiDefaultsModal(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                aria-label="Close AI tailoring defaults dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1.5">
                    Target Page Length
                  </label>
                  <select
                    value={draftAiPrefs.target_length}
                    onChange={(e) =>
                      setDraftAiPrefs((prev) => ({
                        ...prev,
                        target_length: e.target
                          .value as TailoringPreferences["target_length"],
                      }))
                    }
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-purple-200 focus:border-purple-400"
                  >
                    <option value="1_page">Strict 1-Page (High Impact)</option>
                    <option value="2_page">Balanced 2-Page (Default)</option>
                    <option value="auto">Auto (1–2 Pages)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1.5">
                    Emphasis &amp; Tone
                  </label>
                  <select
                    value={draftAiPrefs.focus_tone}
                    onChange={(e) =>
                      setDraftAiPrefs((prev) => ({
                        ...prev,
                        focus_tone: e.target
                          .value as TailoringPreferences["focus_tone"],
                      }))
                    }
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-purple-200 focus:border-purple-400"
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
                <label className="block font-semibold text-gray-700 mb-1.5">
                  Default Custom AI Guidance (optional)
                </label>
                <textarea
                  rows={3}
                  value={draftAiPrefs.custom_guidance || ""}
                  onChange={(e) =>
                    setDraftAiPrefs((prev) => ({
                      ...prev,
                      custom_guidance: e.target.value,
                    }))
                  }
                  placeholder="e.g. Emphasize backend architecture & measurable impact; keep roles older than 5 years concise..."
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-200 focus:border-purple-400"
                />
                <p className="mt-1.5 text-[11px] text-gray-500">
                  You can always override length, tone, and instructions per job in any Tailored Resume.
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-gray-50 border-t border-gray-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAiDefaultsModal(false)}
                className="px-3.5 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-200/70 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveAiDefaults}
                disabled={isSavingAiDefaults}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-60 rounded-xl shadow-xs transition-all cursor-pointer"
              >
                {isSavingAiDefaults ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save Defaults</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
