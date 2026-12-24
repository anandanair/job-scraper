"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { toast } from "sonner";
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
  hydrateResumeSectionFields,
} from "@/lib/resume-sections";
import { ResumeFormFields } from "@/components/resume/ResumeFormFields";
import PreviewPane from "@/components/resume/PreviewPane";
import ResumeStyleSidebar from "./ResumeStyleSidebar";
import {
  Download,
  Save,
  Palette,
  FileText,
  Loader2,
  Columns,
  Eye,
  PanelLeft,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { segmentItem, segmentTrack } from "@/components/shared/surfaces";
import { UnsavedChangesBar } from "@/components/shared/UnsavedChangesBar";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
} from "@/components/ui/app-dialog";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useDemoMode } from "@/components/demo/DemoProvider";
import { useResumeUpload } from "@/components/resume/useResumeUpload";

import { AppSelect } from "@/components/ui/app-select";
interface ResumeStudioClientProps {
  initialBaseResume: Resume | null;
  initialThemeConfig: ResumeThemeConfig;
  initialSavedSettings?: ResumeStyleSetting[];
  defaultTab?: "content" | "style";
  /** False on a paired phone: replacing the resume is done on the computer. */
  canUpload?: boolean;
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
  canUpload = true,
}: ResumeStudioClientProps) {
  // Tab Mode: Content editing vs Design & Style
  const [activeTab, setActiveTab] = useState<"content" | "style">(defaultTab);

  const confirm = useConfirm();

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
  const [savedVersion, setSavedVersion] = useState(0);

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
  const activePdfDataRef = useRef<Uint8Array | null>(null);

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
        toast.success(`Persona "${presetRecord.name}" is now the active default!`);
      }
    } catch {
      toast.error("Failed to switch active persona");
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
        setSavedVersion((v) => v + 1);
        toast.success(`Saved and selected new persona "${finalName}"!`);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to save new persona");
    } finally {
      setIsSavingPreset(false);
    }
  };

  const handleDeleteSavedPreset = async (id: string, name: string) => {
    const confirmed = await confirm({
      title: `Delete "${name}" persona?`,
      description:
        "This removes the saved style persona from your studio. Existing tailored resumes keep their snapshots.",
      tone: "danger",
      confirmLabel: "Delete persona",
      cancelLabel: "Keep persona",
    });
    if (!confirmed) return;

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
        toast.success(`Deleted persona "${name}".`);
      }
    } catch {
      toast.error("Failed to delete persona");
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
    toast.success("Changes discarded", { description: `Back to your last save (style: ${personaName}).` });
  };

  // --- UNIFIED SAVE: Saves BOTH base resume content AND style settings ---
  // Style is saved specifically to the SELECTED persona!
  const handleSaveAll = async () => {
    setIsSavingAll(true);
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
      setSavedVersion((v) => v + 1);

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

      const targetPersonaName = selectedPersona?.name || "your style";
      toast.success("Resume saved", { description: `Design saved to "${targetPersonaName}".` });
    } catch (err: any) {
      toast.error(err.message || "Failed to save changes");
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

          toast.success("PDF downloaded");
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

      toast.success("PDF downloaded");
    } catch (err: any) {
      console.error("Error downloading PDF:", err);
      toast.error(err.message || "Error generating PDF");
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
      setSavedVersion((v) => v + 1);
      setShowAiDefaultsModal(false);
      toast.success("Tailoring settings saved", { description: "New tailored resumes will use them." });
    } catch (err: any) {
      toast.error(err?.message || "Failed to save AI tailoring defaults");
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

  // Unsaved changes = content or design differs from the last saved version.
  // savedVersion bumps whenever the baselines (refs) change so this recomputes.
  const isDirty = useMemo(
    () =>
      JSON.stringify(formData) !== JSON.stringify(baselineFormDataRef.current) ||
      JSON.stringify(theme) !== JSON.stringify(baselineThemeRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formData, theme, savedVersion],
  );

  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  // --- Upload a new resume PDF over the saved one ---
  const isContentDirty = useMemo(
    () => JSON.stringify(formData) !== JSON.stringify(baselineFormDataRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formData, savedVersion],
  );
  const { isDemo } = useDemoMode();
  const uploadInputRef = useRef<HTMLInputElement>(null);
  // Remounts the form after an upload so no field keeps state from the old resume.
  const [formRevision, setFormRevision] = useState(0);
  const { upload, dialog: uploadDialog, error: uploadError, isUploading } = useResumeUpload({
    keyHint: "Check it in Settings.",
    hasUnsavedEdits: isContentDirty,
    onSaved: (resume, profile, replaced) => {
      const next = hydrateResumeSectionFields(resume, theme);
      setFormData(next);
      baselineFormDataRef.current = JSON.parse(JSON.stringify(next));
      setSavedVersion((v) => v + 1);
      setFormRevision((v) => v + 1);

      const notes = [
        replaced
          ? "Scores already on your jobs haven't changed. Rescore any job from its page."
          : "",
        profile.unplacedCount
          ? `Check the "Other" section: some lines couldn't be placed.`
          : "",
      ].filter(Boolean);
      toast.success(replaced ? "Resume replaced" : "Resume saved", {
        description: notes.join(" ") || undefined,
      });
    },
  });

  useEffect(() => {
    if (uploadError) toast.error(uploadError);
  }, [uploadError]);

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Header: title, view controls and main actions (fixed; only the panes scroll) */}
      <header className="shrink-0 pb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Resume Studio</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your main resume. Every tailored resume starts from this one.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className={segmentTrack} role="group" aria-label="What to edit">
            {(
              [
                { id: "content", label: "Content", icon: FileText },
                { id: "style", label: "Design", icon: Palette },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={activeTab === id}
                onClick={() => {
                  setActiveTab(id);
                  if (viewMode === "preview") setViewMode("split");
                }}
                className={segmentItem(activeTab === id && viewMode !== "preview")}
              >
                <Icon className={`size-3.5 ${activeTab === id && viewMode !== "preview" ? "text-primary" : ""}`} />
                {label}
              </button>
            ))}
          </div>

          <div className="hidden lg:block">
          <div className={segmentTrack} role="group" aria-label="Layout">
            {(
              [
                { id: "editor", label: "Edit only", icon: PanelLeft },
                { id: "split", label: "Side by side", icon: Columns },
                { id: "preview", label: "Preview only", icon: Eye },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={viewMode === id}
                onClick={() => setViewMode(id)}
                className={segmentItem(viewMode === id)}
              >
                <Icon className={`size-3.5 ${viewMode === id ? "text-primary" : ""}`} />
              </button>
            ))}
          </div>
          </div>

          <button
            type="button"
            onClick={openAiDefaultsModal}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
            title="How the AI tailors this resume for each job"
          >
            <Sparkles className="size-3.5 text-primary" />
            <span>Tailoring</span>
            <span className="hidden xl:inline font-medium text-muted-foreground">· {aiPrefsBadge}</span>
          </button>

          {canUpload && (
            <>
              <input
                ref={uploadInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void upload(file);
                }}
              />
              <button
                type="button"
                disabled={isUploading || isDemo}
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised hover:text-foreground disabled:opacity-60 cursor-pointer disabled:cursor-default"
                title={isDemo ? "Not available in demo mode" : "Replace this resume with a new PDF"}
              >
                {isUploading ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <UploadCloud className="size-3.5 text-primary" />
                )}
                <span aria-live="polite">{isUploading ? "Reading resume…" : "Upload new"}</span>
              </button>
            </>
          )}

          <button
            type="button"
            disabled={isDownloading}
            onClick={handleDownloadPdf}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:opacity-60 cursor-pointer"
            title="Download the PDF shown in the preview"
          >
            {isDownloading ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
            <span>Download PDF</span>
          </button>
        </div>
      </header>

      {/* Panes */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch overflow-y-auto lg:overflow-hidden">
        {/* Editor */}
        <div
          className={`${
            viewMode === "preview"
              ? "hidden"
              : viewMode === "editor"
                ? "lg:col-span-12 max-w-4xl mx-auto w-full"
                : "lg:col-span-6 xl:col-span-7"
          } max-lg:h-[75dvh] lg:h-full flex flex-col min-h-0 rounded-2xl border border-border/70 bg-muted/40 overflow-hidden`}
        >
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 sm:p-4 space-y-3 pb-24">
            {activeTab === "content" && (
              <ResumeFormFields
                key={formRevision}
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
        </div>

        {/* Live preview */}
        <div
          className={`${
            viewMode === "editor"
              ? "hidden"
              : viewMode === "preview"
                ? "lg:col-span-12"
                : "lg:col-span-6 xl:col-span-5"
          } max-lg:h-[80dvh] lg:h-full flex flex-col min-h-0 rounded-2xl border border-border/70 bg-surface-raised/70 overflow-hidden`}
        >
          <PreviewPane
            className="flex-1"
            resume={formData}
            theme={theme}
            onThemeChange={setTheme}
            onPdfReady={(data) => {
              activePdfDataRef.current = data;
            }}
          />
        </div>
      </div>

      <UnsavedChangesBar
        isDirty={isDirty}
        isSaving={isSavingAll}
        onReset={handleResetToBaseline}
        onSave={handleSaveAll}
      />

      {uploadDialog}

      {/* Default AI Tailoring Preferences Modal */}
      <AppDialog
        open={showAiDefaultsModal}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setShowAiDefaultsModal(false);
        }}
        size="md"
        dismissible={!isSavingAiDefaults}
      >
        <AppDialogHeader
          icon={<Sparkles className="size-4.5" />}
          tone="brand"
          title="Default AI Tailoring Preferences"
          description="Guides automated & 1-click resume generation from your Master Resume"
        />

        <AppDialogBody className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block font-semibold text-foreground-secondary">
                Target Page Length
              </label>
              <AppSelect
                value={draftAiPrefs.target_length}
                onValueChange={(v) =>
                  setDraftAiPrefs((prev) => ({
                    ...prev,
                    target_length: v as TailoringPreferences["target_length"],
                  }))
                }
                aria-label="Target page length"
                options={[
                  { value: "1_page", label: "Strict 1-Page (High Impact)" },
                  { value: "2_page", label: "Balanced 2-Page (Default)" },
                  { value: "auto", label: "Auto (1–2 Pages)" },
                ]}
              />
            </div>

            <div>
              <label className="mb-1.5 block font-semibold text-foreground-secondary">
                Emphasis &amp; Tone
              </label>
              <AppSelect
                value={draftAiPrefs.focus_tone}
                onValueChange={(v) =>
                  setDraftAiPrefs((prev) => ({
                    ...prev,
                    focus_tone: v as TailoringPreferences["focus_tone"],
                  }))
                }
                aria-label="Emphasis and tone"
                options={TAILORING_TONE_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-semibold text-foreground-secondary">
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
              className="w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground-secondary placeholder:text-subtle-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              You can always override length, tone, and instructions per job in any Tailored Resume.
            </p>
          </div>
        </AppDialogBody>

        <AppDialogFooter>
          <button
            type="button"
            disabled={isSavingAiDefaults}
            onClick={() => setShowAiDefaultsModal(false)}
            className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveAiDefaults}
            disabled={isSavingAiDefaults}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-inverse px-4 text-xs font-semibold text-inverse-foreground shadow-xs transition-colors hover:bg-inverse-hover disabled:opacity-60 cursor-pointer"
          >
            {isSavingAiDefaults ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>Save Defaults</span>
          </button>
        </AppDialogFooter>
      </AppDialog>
    </div>
  );
}
