"use client";

import { useState } from "react";
import {
  Resume,
  Education,
  Experience,
  Project,
  Certification,
  Links,
  ResumeLinkItem,
  CustomSection,
  CustomSectionEntry,
  CustomSectionLayout,
} from "@/types";
import {
  Globe,
  Briefcase,
  GraduationCap,
  FolderOpen,
  Award,
  Languages,
  Linkedin,
  Github,
  ExternalLink,
  Plus,
  User,
  FileText,
  Cpu,
  Sparkles,
  MoveUp,
  MoveDown,
  Pencil,
  Trash2,
  Check,
  X,
  Lock,
  Layers,
  RotateCcw,
  Loader2,
  Wand2,
} from "lucide-react";
import { SectionCard, FormField, AddItemButton } from "./ResumeFormUI";
import { TagListEditor } from "./TagListEditor";
import { BulletListEditor } from "./BulletListEditor";
import { CollapsibleCard } from "./CollapsibleCard";
import {
  CORE_SECTION_KEYS,
  CUSTOM_SECTION_TEMPLATES,
  LINK_PRESETS,
  OPTIONAL_PREDEFINED_KEYS,
  PREDEFINED_SECTION_LABELS,
  convertCustomSectionLayout,
  createCustomSection,
  isCoreSection,
  normalizeLinkHref,
  normalizeLinksList,
  resolveResumeSectionConfig,
} from "@/lib/resume-sections";

export type InlineAiAssistAction =
  | "shorten"
  | "quantify"
  | "align_keywords"
  | "custom";

export interface InlineAiAssistRequest {
  targetType: "summary" | "experience" | "project" | "custom_entry";
  action: InlineAiAssistAction;
  index?: number;
  customSectionId?: string;
  customPrompt?: string;
}

export interface ResumeFormProps {
  formData: Resume;
  updateField: (field: keyof Resume, value: any) => void;
  updateNestedField: <T extends object>(
    section: keyof Resume,
    index: number,
    field: keyof T,
    value: any,
  ) => void;
  updateLinkField?: (field: keyof Links, value: string) => void;
  addArrayItem: (section: keyof Resume, template: object) => void;
  removeArrayItem: (section: keyof Resume, index: number) => void;
  moveArrayItem?: (
    section: keyof Resume,
    fromIndex: number,
    toIndex: number,
  ) => void;
  editorMode?: "master" | "tailored";
  masterResume?: Resume | null;
  onAiAssist?: (req: InlineAiAssistRequest) => Promise<void>;
  aiAssistBusyKey?: string | null;
}

const CLEAN_BULLET_REGEX = /^[\s•*–—◦▪‣⁃+\-]+/g;

/**
 * Resolves live bullets for BulletListEditor without trimming trailing spaces
 * or stripping empty strings (which would block Space typing and Add Bullet).
 */
function normalizeBulletsList(
  bullets?: string[] | null,
  description?: string | null,
): string[] {
  if (Array.isArray(bullets) && bullets.length > 0) {
    return bullets.map((l) => (typeof l === "string" ? l : ""));
  }
  if (description && description.trim()) {
    return description
      .split("\n")
      .map((l) => l.trim().replace(CLEAN_BULLET_REGEX, "").trim())
      .filter(Boolean);
  }
  return [];
}

function InlineAiPolishBar({
  busy,
  onRun,
  onResetToMaster,
}: {
  busy: boolean;
  onRun: (action: InlineAiAssistAction, customPrompt?: string) => void;
  onResetToMaster?: () => void;
}) {
  const [showCustom, setShowCustom] = useState(false);
  const [customPrompt, setCustomPrompt] = useState("");

  return (
    <div className="rounded-xl border border-primary-border/80 bg-primary-soft/40 p-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-primary-soft-foreground mr-1">
            {busy ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <Wand2 size={12} />
            )}
            <span>AI Polish:</span>
          </span>
          {(
            [
              { id: "shorten", label: "Shorten" },
              { id: "quantify", label: "Quantify Impact" },
              { id: "align_keywords", label: "Align Keywords" },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              disabled={busy}
              onClick={() => onRun(btn.id)}
              className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-card hover:bg-primary/12 text-primary-soft-foreground border border-primary-border disabled:opacity-50 transition-colors cursor-pointer"
            >
              {btn.label}
            </button>
          ))}
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowCustom((prev) => !prev)}
            className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-card hover:bg-purple/12 text-purple-soft-foreground border border-purple-border disabled:opacity-50 transition-colors cursor-pointer"
          >
            Custom...
          </button>
        </div>

        {onResetToMaster && (
          <button
            type="button"
            disabled={busy}
            onClick={onResetToMaster}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-card hover:bg-surface-raised text-foreground-secondary border border-border disabled:opacity-50 transition-colors cursor-pointer"
            title="Restore original wording from Master Resume"
          >
            <RotateCcw size={11} />
            <span>Reset to Master</span>
          </button>
        )}
      </div>

      {showCustom && (
        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && customPrompt.trim()) {
                onRun("custom", customPrompt.trim());
                setCustomPrompt("");
                setShowCustom(false);
              }
            }}
            placeholder="e.g. Emphasize distributed caching and keep to 2 bullets..."
            className="flex-1 px-2.5 py-1 text-xs bg-card border border-primary-border rounded-lg text-foreground-secondary focus:outline-none focus:ring-1 focus:ring-primary/50"
          />
          <button
            type="button"
            disabled={busy || !customPrompt.trim()}
            onClick={() => {
              onRun("custom", customPrompt.trim());
              setCustomPrompt("");
              setShowCustom(false);
            }}
            className="px-2.5 py-1 text-xs font-semibold bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-40 cursor-pointer"
          >
            Apply
          </button>
        </div>
      )}
    </div>
  );
}

export function ResumeFormFields({
  formData,
  updateField,
  updateNestedField,
  updateLinkField,
  addArrayItem,
  removeArrayItem,
  moveArrayItem,
  editorMode,
  masterResume,
  onAiAssist,
  aiAssistBusyKey,
}: ResumeFormProps) {
  const {
    sectionOrder,
    hiddenSections,
    sectionTitles,
    customSectionMap,
  } = resolveResumeSectionConfig(formData);

  const visibleBodyOrder = sectionOrder.filter(
    (key) => !hiddenSections.has(key),
  );

  // Default: EVERYTHING collapsed
  const [sectionsExpanded, setSectionsExpanded] = useState<
    Record<string, boolean>
  >({
    personal: false,
    links: false,
    summary: false,
    skills: false,
    experience: false,
    education: false,
    projects: false,
    certifications: false,
    languages: false,
  });

  const [expExpanded, setExpExpanded] = useState<Record<number, boolean>>({});
  const [projExpanded, setProjExpanded] = useState<Record<number, boolean>>({});
  const [eduExpanded, setEduExpanded] = useState<Record<number, boolean>>({});
  const [certExpanded, setCertExpanded] = useState<Record<number, boolean>>({});
  const [customEntryExpanded, setCustomEntryExpanded] = useState<
    Record<string, boolean>
  >({});

  // Inline rename state
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>("");

  // Add section panel state
  const [isAddSectionOpen, setIsAddSectionOpen] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newSectionLayout, setNewSectionLayout] =
    useState<CustomSectionLayout>("entries");
  const [newSectionAlwaysInclude, setNewSectionAlwaysInclude] = useState(true);

  const activeSectionKeys = [
    "personal",
    ...(hiddenSections.has("links") ? [] : ["links"]),
    ...visibleBodyOrder,
  ];
  const isAllSectionsExpanded =
    activeSectionKeys.length > 0 &&
    activeSectionKeys.every((k) => sectionsExpanded[k] === true);

  const toggleAllSections = () => {
    const nextVal = !isAllSectionsExpanded;
    const next: Record<string, boolean> = {};
    for (const k of activeSectionKeys) {
      next[k] = nextVal;
    }
    setSectionsExpanded((prev) => ({ ...prev, ...next }));
  };

  const toggleSection = (sectionKey: string) => {
    setSectionsExpanded((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  };

  // --- Section Management Handlers ---
  const handleMoveVisibleSection = (
    sectionKey: string,
    direction: "up" | "down",
  ) => {
    const visibleIdx = visibleBodyOrder.indexOf(sectionKey);
    const targetVisibleIdx =
      direction === "up" ? visibleIdx - 1 : visibleIdx + 1;
    if (
      visibleIdx < 0 ||
      targetVisibleIdx < 0 ||
      targetVisibleIdx >= visibleBodyOrder.length
    ) {
      return;
    }

    const swapTargetKey = visibleBodyOrder[targetVisibleIdx];
    const nextOrder = [...sectionOrder];
    const idxA = nextOrder.indexOf(sectionKey);
    const idxB = nextOrder.indexOf(swapTargetKey);
    if (idxA < 0 || idxB < 0) return;
    nextOrder[idxA] = swapTargetKey;
    nextOrder[idxB] = sectionKey;
    updateField("section_order", nextOrder);
  };

  const handleStartRename = (sectionKey: string) => {
    setRenamingKey(sectionKey);
    setRenameDraft(
      sectionTitles[sectionKey] || PREDEFINED_SECTION_LABELS[sectionKey] || "",
    );
  };

  const handleCommitRename = (sectionKey: string) => {
    const trimmed = renameDraft.trim();
    const customSec = customSectionMap.get(sectionKey);

    if (customSec) {
      if (trimmed) {
        const nextCustom = (formData.custom_sections || []).map((cs) =>
          cs.id === sectionKey ? { ...cs, title: trimmed } : cs,
        );
        updateField("custom_sections", nextCustom);
      }
    } else {
      const nextTitles = { ...(formData.section_titles || {}) };
      if (trimmed && trimmed !== PREDEFINED_SECTION_LABELS[sectionKey]) {
        nextTitles[sectionKey] = trimmed;
      } else {
        delete nextTitles[sectionKey];
      }
      updateField("section_titles", nextTitles);
    }
    setRenamingKey(null);
  };

  const handleRemoveSection = (sectionKey: string) => {
    if (isCoreSection(sectionKey)) return;

    if (customSectionMap.has(sectionKey)) {
      updateField(
        "custom_sections",
        (formData.custom_sections || []).filter((cs) => cs.id !== sectionKey),
      );
      updateField(
        "section_order",
        sectionOrder.filter((k) => k !== sectionKey),
      );
      updateField(
        "hidden_sections",
        Array.from(hiddenSections).filter((k) => k !== sectionKey),
      );
      return;
    }

    const nextHidden = new Set(hiddenSections);
    nextHidden.add(sectionKey);
    updateField("hidden_sections", Array.from(nextHidden));
  };

  const handleRestoreOptionalSection = (sectionKey: string) => {
    const nextHidden = Array.from(hiddenSections).filter(
      (k) => k !== sectionKey,
    );
    updateField("hidden_sections", nextHidden);
    setSectionsExpanded((prev) => ({ ...prev, [sectionKey]: true }));
    setIsAddSectionOpen(false);
  };

  const handleAddCustomSection = (
    title: string,
    layout: CustomSectionLayout,
    alwaysInclude: boolean,
  ) => {
    const created = createCustomSection(title, layout, alwaysInclude);
    if (layout === "entries") {
      created.entries = [
        {
          title: "",
          subtitle: "",
          location: "",
          date: "",
          url: "",
          bullets: [""],
          description: "",
          context_notes: "",
        },
      ];
      setCustomEntryExpanded((prev) => ({ ...prev, [`${created.id}-0`]: true }));
    }
    updateField("custom_sections", [
      ...(formData.custom_sections || []),
      created,
    ]);
    updateField("section_order", [...sectionOrder, created.id]);
    setSectionsExpanded((prev) => ({ ...prev, [created.id]: true }));
    setNewSectionTitle("");
    setNewSectionLayout("entries");
    setNewSectionAlwaysInclude(true);
    setIsAddSectionOpen(false);
  };

  const updateCustomSection = (
    sectionId: string,
    updater: (sec: CustomSection) => CustomSection,
  ) => {
    updateField(
      "custom_sections",
      (formData.custom_sections || []).map((cs) =>
        cs.id === sectionId ? updater(cs) : cs,
      ),
    );
  };

  // --- Item Expand/Collapse Helpers ---
  const expCount = formData.experience?.length || 0;
  const isAllExpExpanded =
    expCount > 0 &&
    Array.from({ length: expCount }).every((_, i) => expExpanded[i] === true);
  const toggleAllExp = () => {
    const next: Record<number, boolean> = {};
    for (let i = 0; i < expCount; i++) next[i] = !isAllExpExpanded;
    setExpExpanded(next);
  };

  const projCount = formData.projects?.length || 0;
  const isAllProjExpanded =
    projCount > 0 &&
    Array.from({ length: projCount }).every((_, i) => projExpanded[i] === true);
  const toggleAllProj = () => {
    const next: Record<number, boolean> = {};
    for (let i = 0; i < projCount; i++) next[i] = !isAllProjExpanded;
    setProjExpanded(next);
  };

  const eduCount = formData.education?.length || 0;
  const isAllEduExpanded =
    eduCount > 0 &&
    Array.from({ length: eduCount }).every((_, i) => eduExpanded[i] === true);
  const toggleAllEdu = () => {
    const next: Record<number, boolean> = {};
    for (let i = 0; i < eduCount; i++) next[i] = !isAllEduExpanded;
    setEduExpanded(next);
  };

  const certCount = formData.certifications?.length || 0;
  const isAllCertExpanded =
    certCount > 0 &&
    Array.from({ length: certCount }).every((_, i) => certExpanded[i] === true);
  const toggleAllCert = () => {
    const next: Record<number, boolean> = {};
    for (let i = 0; i < certCount; i++) next[i] = !isAllCertExpanded;
    setCertExpanded(next);
  };

  const removedOptionalKeys = OPTIONAL_PREDEFINED_KEYS.filter((k) =>
    hiddenSections.has(k),
  );

  const getSavedHintForOptional = (key: string): string | null => {
    if (key === "links") {
      const count = normalizeLinksList(formData.links).length;
      return count > 0 ? `${count} saved` : null;
    }
    if (key === "summary" && formData.summary?.trim()) return "Saved text";
    if (key === "projects" && (formData.projects?.length || 0) > 0)
      return `${formData.projects.length} saved`;
    if (key === "certifications" && (formData.certifications?.length || 0) > 0)
      return `${formData.certifications.length} saved`;
    if (key === "languages" && (formData.languages?.length || 0) > 0)
      return `${formData.languages.length} saved`;
    return null;
  };

  const renderBodyHeaderControls = (sectionKey: string, visibleIdx: number) => {
    const core = CORE_SECTION_KEYS.has(sectionKey);
    const isCustom = customSectionMap.has(sectionKey);

    return (
      <div className="flex items-center gap-0.5 pl-1 border-l border-border/80">
        <button
          type="button"
          onClick={() => handleStartRename(sectionKey)}
          className="p-1.5 rounded-lg text-subtle-foreground hover:text-foreground-secondary hover:bg-surface-raised transition-colors cursor-pointer"
          title="Rename Section Heading"
        >
          <Pencil size={13} />
        </button>
        <button
          type="button"
          disabled={visibleIdx <= 0}
          onClick={() => handleMoveVisibleSection(sectionKey, "up")}
          className="p-1.5 rounded-lg text-subtle-foreground hover:text-foreground-secondary hover:bg-surface-raised disabled:opacity-25 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-default"
          title="Move Section Up"
        >
          <MoveUp size={13} />
        </button>
        <button
          type="button"
          disabled={visibleIdx >= visibleBodyOrder.length - 1}
          onClick={() => handleMoveVisibleSection(sectionKey, "down")}
          className="p-1.5 rounded-lg text-subtle-foreground hover:text-foreground-secondary hover:bg-surface-raised disabled:opacity-25 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-default"
          title="Move Section Down"
        >
          <MoveDown size={13} />
        </button>
        {core ? (
          <span
            className="p-1.5 text-subtle-foreground"
            title="Core section (cannot be removed)"
          >
            <Lock size={12} />
          </span>
        ) : (
          <button
            type="button"
            onClick={() => handleRemoveSection(sectionKey)}
            className="p-1.5 rounded-lg text-subtle-foreground hover:text-danger hover:bg-danger-soft transition-colors cursor-pointer"
            title={
              isCustom
                ? "Delete Custom Section"
                : "Remove Section from Resume (saved data is preserved)"
            }
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
    );
  };

  const renderRenameTitleNode = (sectionKey: string) => {
    if (renamingKey !== sectionKey) return undefined;
    return (
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={renameDraft}
          onChange={(e) => setRenameDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleCommitRename(sectionKey);
            if (e.key === "Escape") setRenamingKey(null);
          }}
          className="px-2.5 py-1 text-xs sm:text-sm font-semibold border border-blue/50 rounded-lg bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-blue-border w-full"
          placeholder={PREDEFINED_SECTION_LABELS[sectionKey] || "Section Title"}
          autoFocus
        />
        <button
          type="button"
          onClick={() => handleCommitRename(sectionKey)}
          className="p-1 text-success hover:bg-success-soft rounded-md cursor-pointer"
          title="Save Heading"
        >
          <Check size={14} />
        </button>
        <button
          type="button"
          onClick={() => setRenamingKey(null)}
          className="p-1 text-subtle-foreground hover:bg-surface-raised rounded-md cursor-pointer"
          title="Cancel"
        >
          <X size={14} />
        </button>
      </div>
    );
  };

  const renderBodySection = (sectionKey: string, visibleIdx: number) => {
    const title =
      sectionTitles[sectionKey] ||
      PREDEFINED_SECTION_LABELS[sectionKey] ||
      sectionKey;
    const headerControls = renderBodyHeaderControls(sectionKey, visibleIdx);
    const titleNode = renderRenameTitleNode(sectionKey);

    if (sectionKey === "summary") {
      return (
        <SectionCard
          key="summary"
          icon={<FileText size={18} />}
          title={title}
          titleNode={titleNode}
          accentColor="amber"
          isExpanded={sectionsExpanded.summary}
          onToggle={() => toggleSection("summary")}
          badge={formData.summary?.trim() ? "Provided" : "Empty"}
          headerControls={headerControls}
        >
          <div className="space-y-3">
            {onAiAssist && (
              <InlineAiPolishBar
                busy={aiAssistBusyKey === "summary"}
                onRun={(action, customPrompt) =>
                  onAiAssist({ targetType: "summary", action, customPrompt })
                }
                onResetToMaster={
                  masterResume?.summary
                    ? () => updateField("summary", masterResume.summary)
                    : undefined
                }
              />
            )}
            <FormField
              label="Summary"
              id="edit-summary"
              value={formData.summary || ""}
              onChange={(e) => updateField("summary", e.target.value)}
              rows={4}
            />
          </div>
        </SectionCard>
      );
    }

    if (sectionKey === "skills") {
      return (
        <SectionCard
          key="skills"
          icon={<Cpu size={18} />}
          title={title}
          titleNode={titleNode}
          accentColor="emerald"
          isExpanded={sectionsExpanded.skills}
          onToggle={() => toggleSection("skills")}
          badge={`${formData.skills?.length || 0} skills`}
          headerControls={headerControls}
        >
          <TagListEditor
            label="Skills List"
            id="edit-skills"
            items={Array.isArray(formData.skills) ? formData.skills : []}
            onChange={(newSkills) => updateField("skills", newSkills)}
            placeholder="Type a skill and press Enter or comma (e.g. Python, Docker)..."
          />
        </SectionCard>
      );
    }

    if (sectionKey === "experience") {
      return (
        <SectionCard
          key="experience"
          icon={<Briefcase size={18} />}
          title={title}
          titleNode={titleNode}
          accentColor="indigo"
          isExpanded={sectionsExpanded.experience}
          onToggle={() => toggleSection("experience")}
          badge={`${expCount} ${expCount === 1 ? "role" : "roles"}`}
          headerControls={headerControls}
          action={
            <div className="flex items-center gap-2">
              {expCount > 0 && (
                <button
                  type="button"
                  onClick={toggleAllExp}
                  className="hidden @2xl/section:inline-flex items-center h-7 rounded-full px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
                >
                  {isAllExpExpanded ? "Collapse all" : "Expand all"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  addArrayItem("experience", {
                    job_title: "",
                    company: "",
                    location: "",
                    start_date: "",
                    end_date: "",
                    technologies: [],
                    bullets: [""],
                    description: "",
                    context_notes: "",
                  } as Experience);
                  setExpExpanded((prev) => ({ ...prev, [expCount]: true }));
                }}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-primary-border hover:bg-primary-soft/40 hover:text-primary-soft-foreground cursor-pointer"
              >
                <Plus size={13} />
                <span className="sr-only @xl/section:not-sr-only">Add Role</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {formData.experience?.map((exp, i) => {
              const activeBullets = normalizeBulletsList(
                exp.bullets,
                exp.description,
              );
              const nonEmptyBulletCount = activeBullets.filter((b) =>
                b.trim(),
              ).length;
              const isItemExpanded = expExpanded[i] === true;

              return (
                <CollapsibleCard
                  key={i}
                  title={exp.job_title || "Untitled Role"}
                  subtitle={exp.company}
                  themeColor="indigo"
                  dateBadge={
                    exp.start_date || exp.end_date
                      ? `${exp.start_date || ""} - ${exp.end_date || "Present"}`
                      : null
                  }
                  metaBadge={`${nonEmptyBulletCount} ${
                    nonEmptyBulletCount === 1 ? "bullet" : "bullets"
                  }`}
                  techBadges={exp.technologies}
                  isHidden={Boolean(exp.hidden)}
                  onToggleHidden={() =>
                    updateNestedField<Experience>(
                      "experience",
                      i,
                      "hidden",
                      !exp.hidden,
                    )
                  }
                  isPinned={Boolean(exp.pinned)}
                  onTogglePin={
                    editorMode === "master"
                      ? () =>
                          updateNestedField<Experience>(
                            "experience",
                            i,
                            "pinned",
                            !exp.pinned,
                          )
                      : undefined
                  }
                  onResetToMaster={
                    masterResume
                      ? () => {
                          const match = (masterResume.experience || []).find(
                            (m) =>
                              m.company?.toLowerCase().trim() ===
                                exp.company?.toLowerCase().trim() &&
                              m.job_title?.toLowerCase().trim() ===
                                exp.job_title?.toLowerCase().trim(),
                          );
                          if (match) {
                            const restoredBullets = normalizeBulletsList(
                              match.bullets,
                              match.description,
                            );
                            updateNestedField<Experience>(
                              "experience",
                              i,
                              "bullets",
                              restoredBullets as any,
                            );
                            updateNestedField<Experience>(
                              "experience",
                              i,
                              "description",
                              restoredBullets.join("\n") as any,
                            );
                          }
                        }
                      : undefined
                  }
                  onRemove={() => removeArrayItem("experience", i)}
                  onMoveUp={
                    moveArrayItem
                      ? () => moveArrayItem("experience", i, i - 1)
                      : undefined
                  }
                  onMoveDown={
                    moveArrayItem
                      ? () => moveArrayItem("experience", i, i + 1)
                      : undefined
                  }
                  canMoveUp={i > 0}
                  canMoveDown={i < (formData.experience?.length || 0) - 1}
                  isExpanded={isItemExpanded}
                  onToggle={() =>
                    setExpExpanded((prev) => ({
                      ...prev,
                      [i]: !isItemExpanded,
                    }))
                  }
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <FormField
                      label="Job Title"
                      id={`exp-title-${i}`}
                      value={exp.job_title || ""}
                      placeholder="e.g. Lead Full-Stack Engineer"
                      onChange={(e) =>
                        updateNestedField<Experience>(
                          "experience",
                          i,
                          "job_title",
                          e.target.value,
                        )
                      }
                    />
                    <FormField
                      label="Company / Organization"
                      id={`exp-company-${i}`}
                      value={exp.company || ""}
                      placeholder="e.g. Acme Corporation"
                      onChange={(e) =>
                        updateNestedField<Experience>(
                          "experience",
                          i,
                          "company",
                          e.target.value,
                        )
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <FormField
                      label="Location"
                      id={`exp-location-${i}`}
                      value={exp.location || ""}
                      placeholder="e.g. Singapore (or Remote)"
                      onChange={(e) =>
                        updateNestedField<Experience>(
                          "experience",
                          i,
                          "location",
                          e.target.value,
                        )
                      }
                    />
                    <FormField
                      label="Start Date"
                      id={`exp-start-${i}`}
                      value={exp.start_date || ""}
                      placeholder="e.g. Jan 2022"
                      onChange={(e) =>
                        updateNestedField<Experience>(
                          "experience",
                          i,
                          "start_date",
                          e.target.value,
                        )
                      }
                    />
                    <FormField
                      label="End Date"
                      id={`exp-end-${i}`}
                      value={exp.end_date || ""}
                      placeholder="Present"
                      onChange={(e) =>
                        updateNestedField<Experience>(
                          "experience",
                          i,
                          "end_date",
                          e.target.value,
                        )
                      }
                    />
                  </div>

                  <TagListEditor
                    label="Technologies & Tools Used in this Role"
                    id={`exp-tech-${i}`}
                    items={
                      Array.isArray(exp.technologies) ? exp.technologies : []
                    }
                    onChange={(techs) => {
                      updateNestedField<Experience>(
                        "experience",
                        i,
                        "technologies",
                        techs as any,
                      );
                    }}
                    placeholder="e.g. React, TypeScript, Docker, PostgreSQL (press Enter or comma)"
                    compact
                  />

                  <BulletListEditor
                    label="Role Achievements & Responsibilities"
                    bullets={activeBullets}
                    onChange={(newBullets) => {
                      updateNestedField<Experience>(
                        "experience",
                        i,
                        "bullets",
                        newBullets as any,
                      );
                      updateNestedField<Experience>(
                        "experience",
                        i,
                        "description",
                        newBullets.join("\n") as any,
                      );
                    }}
                    placeholder="Accomplished [X], as measured by [Y], by doing [Z] (e.g., Automated incident escalation pipeline reducing P1 triage by 45%)..."
                  />

                  {onAiAssist && (
                    <InlineAiPolishBar
                      busy={aiAssistBusyKey === `experience-${i}`}
                      onRun={(action, customPrompt) =>
                        onAiAssist({
                          targetType: "experience",
                          index: i,
                          action,
                          customPrompt,
                        })
                      }
                    />
                  )}

                  <details className="group border border-purple-border/60 bg-purple-soft/30 rounded-xl p-3 transition-all">
                    <summary className="cursor-pointer text-xs font-semibold text-purple-soft-foreground flex items-center justify-between select-none">
                      <span className="flex items-center gap-2">
                        <span className="p-1 rounded-md bg-purple/12 text-purple-soft-foreground">
                          <Sparkles size={13} />
                        </span>
                        <span>AI Context &amp; Architecture Notes</span>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-purple-soft/60 text-purple-soft-foreground">
                          Hidden from PDF
                        </span>
                      </span>
                      <span className="text-[11px] text-purple-soft-foreground font-medium group-open:hidden">
                        Click to expand &darr;
                      </span>
                    </summary>
                    <div className="mt-2.5 pt-2 border-t border-purple-border/60">
                      <textarea
                        rows={3}
                        value={exp.context_notes || ""}
                        onChange={(e) =>
                          updateNestedField<Experience>(
                            "experience",
                            i,
                            "context_notes",
                            e.target.value as any,
                          )
                        }
                        placeholder="Private notes for AI tailoring & interview prep (e.g. metrics, trade-offs, architecture decisions, major incidents)..."
                        className="w-full px-3.5 py-2 text-xs sm:text-sm border border-purple-border rounded-xl bg-card text-foreground-secondary placeholder:text-subtle-foreground focus:outline-none focus:ring-2 focus:ring-purple-border/30 font-sans leading-relaxed"
                      />
                    </div>
                  </details>
                </CollapsibleCard>
              );
            })}

            <AddItemButton
              label="Add Experience Role"
              onClick={() => {
                addArrayItem("experience", {
                  job_title: "",
                  company: "",
                  location: "",
                  start_date: "",
                  end_date: "",
                  technologies: [],
                  bullets: [""],
                  description: "",
                  context_notes: "",
                } as Experience);
                setExpExpanded((prev) => ({ ...prev, [expCount]: true }));
              }}
            />
          </div>
        </SectionCard>
      );
    }

    if (sectionKey === "education") {
      return (
        <SectionCard
          key="education"
          icon={<GraduationCap size={18} />}
          title={title}
          titleNode={titleNode}
          accentColor="blue"
          isExpanded={sectionsExpanded.education}
          onToggle={() => toggleSection("education")}
          badge={`${eduCount} ${eduCount === 1 ? "degree" : "degrees"}`}
          headerControls={headerControls}
          action={
            <div className="flex items-center gap-2">
              {eduCount > 0 && (
                <button
                  type="button"
                  onClick={toggleAllEdu}
                  className="hidden @2xl/section:inline-flex items-center h-7 rounded-full px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
                >
                  {isAllEduExpanded ? "Collapse all" : "Expand all"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  addArrayItem("education", {
                    degree: "",
                    field_of_study: "",
                    institution: "",
                    start_year: "",
                    end_year: "",
                  } as Education);
                  setEduExpanded((prev) => ({ ...prev, [eduCount]: true }));
                }}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-primary-border hover:bg-primary-soft/40 hover:text-primary-soft-foreground cursor-pointer"
              >
                <Plus size={13} />
                <span className="sr-only @xl/section:not-sr-only">Add Education</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {formData.education?.map((edu, i) => {
              const isItemExpanded = eduExpanded[i] === true;
              const displayTitle = edu.degree
                ? `${edu.degree}${edu.field_of_study ? ` in ${edu.field_of_study}` : ""}`
                : "Degree / Qualification";

              return (
                <CollapsibleCard
                  key={i}
                  title={displayTitle}
                  subtitle={edu.institution}
                  themeColor="blue"
                  dateBadge={
                    edu.start_year || edu.end_year
                      ? `${edu.start_year || ""} - ${edu.end_year || "Present"}`
                      : null
                  }
                  isHidden={Boolean(edu.hidden)}
                  onToggleHidden={() =>
                    updateNestedField<Education>(
                      "education",
                      i,
                      "hidden",
                      !edu.hidden,
                    )
                  }
                  onRemove={() => removeArrayItem("education", i)}
                  onMoveUp={
                    moveArrayItem
                      ? () => moveArrayItem("education", i, i - 1)
                      : undefined
                  }
                  onMoveDown={
                    moveArrayItem
                      ? () => moveArrayItem("education", i, i + 1)
                      : undefined
                  }
                  canMoveUp={i > 0}
                  canMoveDown={i < (formData.education?.length || 0) - 1}
                  isExpanded={isItemExpanded}
                  onToggle={() =>
                    setEduExpanded((prev) => ({
                      ...prev,
                      [i]: !isItemExpanded,
                    }))
                  }
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <FormField
                      label="Degree / Qualification"
                      id={`edu-degree-${i}`}
                      value={edu.degree || ""}
                      placeholder="e.g. B.Sc. (Hons) or Diploma"
                      onChange={(e) =>
                        updateNestedField<Education>(
                          "education",
                          i,
                          "degree",
                          e.target.value,
                        )
                      }
                    />
                    <FormField
                      label="Field of Study / Major"
                      id={`edu-field-${i}`}
                      value={edu.field_of_study || ""}
                      placeholder="e.g. Cybersecurity and Networks"
                      onChange={(e) =>
                        updateNestedField<Education>(
                          "education",
                          i,
                          "field_of_study",
                          e.target.value,
                        )
                      }
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div className="md:col-span-2">
                      <FormField
                        label="Institution / University"
                        id={`edu-inst-${i}`}
                        value={edu.institution || ""}
                        placeholder="e.g. Teesside University"
                        onChange={(e) =>
                          updateNestedField<Education>(
                            "education",
                            i,
                            "institution",
                            e.target.value,
                          )
                        }
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <FormField
                        label="Start Year"
                        id={`edu-start-${i}`}
                        value={edu.start_year || ""}
                        placeholder="e.g. 2023"
                        onChange={(e) =>
                          updateNestedField<Education>(
                            "education",
                            i,
                            "start_year",
                            e.target.value,
                          )
                        }
                      />
                      <FormField
                        label="End Year"
                        id={`edu-end-${i}`}
                        value={edu.end_year || ""}
                        placeholder="e.g. 2024"
                        onChange={(e) =>
                          updateNestedField<Education>(
                            "education",
                            i,
                            "end_year",
                            e.target.value,
                          )
                        }
                      />
                    </div>
                  </div>
                </CollapsibleCard>
              );
            })}

            <AddItemButton
              label="Add Education"
              onClick={() => {
                addArrayItem("education", {
                  degree: "",
                  field_of_study: "",
                  institution: "",
                  start_year: "",
                  end_year: "",
                } as Education);
                setEduExpanded((prev) => ({ ...prev, [eduCount]: true }));
              }}
            />
          </div>
        </SectionCard>
      );
    }

    if (sectionKey === "projects") {
      return (
        <SectionCard
          key="projects"
          icon={<FolderOpen size={18} />}
          title={title}
          titleNode={titleNode}
          accentColor="purple"
          isExpanded={sectionsExpanded.projects}
          onToggle={() => toggleSection("projects")}
          badge={`${projCount} ${projCount === 1 ? "project" : "projects"}`}
          headerControls={headerControls}
          action={
            <div className="flex items-center gap-2">
              {projCount > 0 && (
                <button
                  type="button"
                  onClick={toggleAllProj}
                  className="hidden @2xl/section:inline-flex items-center h-7 rounded-full px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
                >
                  {isAllProjExpanded ? "Collapse all" : "Expand all"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  addArrayItem("projects", {
                    name: "",
                    role: "",
                    url: "",
                    date: "",
                    technologies: [],
                    bullets: [""],
                    description: "",
                    context_notes: "",
                  } as Project);
                  setProjExpanded((prev) => ({ ...prev, [projCount]: true }));
                }}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-primary-border hover:bg-primary-soft/40 hover:text-primary-soft-foreground cursor-pointer"
              >
                <Plus size={13} />
                <span className="sr-only @xl/section:not-sr-only">Add Project</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {formData.projects?.map((proj, i) => {
              const activeBullets = normalizeBulletsList(
                proj.bullets,
                proj.description,
              );
              const nonEmptyBulletCount = activeBullets.filter((b) =>
                b.trim(),
              ).length;
              const isItemExpanded = projExpanded[i] === true;

              return (
                <CollapsibleCard
                  key={i}
                  title={proj.name || "Untitled Project"}
                  subtitle={proj.role}
                  themeColor="purple"
                  dateBadge={proj.date}
                  metaBadge={`${nonEmptyBulletCount} ${
                    nonEmptyBulletCount === 1 ? "bullet" : "bullets"
                  }`}
                  techBadges={proj.technologies}
                  isHidden={Boolean(proj.hidden)}
                  onToggleHidden={() =>
                    updateNestedField<Project>(
                      "projects",
                      i,
                      "hidden",
                      !proj.hidden,
                    )
                  }
                  isPinned={Boolean(proj.pinned)}
                  onTogglePin={
                    editorMode === "master"
                      ? () =>
                          updateNestedField<Project>(
                            "projects",
                            i,
                            "pinned",
                            !proj.pinned,
                          )
                      : undefined
                  }
                  onResetToMaster={
                    masterResume
                      ? () => {
                          const match = (masterResume.projects || []).find(
                            (m) =>
                              m.name?.toLowerCase().trim() ===
                              proj.name?.toLowerCase().trim(),
                          );
                          if (match) {
                            const restoredBullets = normalizeBulletsList(
                              match.bullets,
                              match.description,
                            );
                            updateNestedField<Project>(
                              "projects",
                              i,
                              "bullets",
                              restoredBullets as any,
                            );
                            updateNestedField<Project>(
                              "projects",
                              i,
                              "description",
                              restoredBullets.join("\n") as any,
                            );
                          }
                        }
                      : undefined
                  }
                  onRemove={() => removeArrayItem("projects", i)}
                  onMoveUp={
                    moveArrayItem
                      ? () => moveArrayItem("projects", i, i - 1)
                      : undefined
                  }
                  onMoveDown={
                    moveArrayItem
                      ? () => moveArrayItem("projects", i, i + 1)
                      : undefined
                  }
                  canMoveUp={i > 0}
                  canMoveDown={i < (formData.projects?.length || 0) - 1}
                  isExpanded={isItemExpanded}
                  onToggle={() =>
                    setProjExpanded((prev) => ({
                      ...prev,
                      [i]: !isItemExpanded,
                    }))
                  }
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <FormField
                      label="Project Name"
                      id={`proj-name-${i}`}
                      value={proj.name || ""}
                      placeholder="e.g. Click4IT IT Support Portal"
                      onChange={(e) =>
                        updateNestedField<Project>(
                          "projects",
                          i,
                          "name",
                          e.target.value,
                        )
                      }
                    />
                    <FormField
                      label="Your Role / Position"
                      id={`proj-role-${i}`}
                      value={proj.role || ""}
                      placeholder="e.g. Lead Full-Stack Architect / Solo Creator"
                      onChange={(e) =>
                        updateNestedField<Project>(
                          "projects",
                          i,
                          "role",
                          e.target.value,
                        )
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <FormField
                      label="Project URL / GitHub / Live Demo"
                      id={`proj-url-${i}`}
                      value={proj.url || ""}
                      placeholder="https://github.com/... or https://..."
                      onChange={(e) =>
                        updateNestedField<Project>(
                          "projects",
                          i,
                          "url",
                          e.target.value,
                        )
                      }
                    />
                    <FormField
                      label="Date / Period"
                      id={`proj-date-${i}`}
                      value={proj.date || ""}
                      placeholder="e.g. 2024 or Jan 2024 - Present"
                      onChange={(e) =>
                        updateNestedField<Project>(
                          "projects",
                          i,
                          "date",
                          e.target.value,
                        )
                      }
                    />
                  </div>

                  <TagListEditor
                    label="Technologies Used"
                    id={`proj-tech-${i}`}
                    items={
                      Array.isArray(proj.technologies) ? proj.technologies : []
                    }
                    onChange={(techs) => {
                      updateNestedField<Project>(
                        "projects",
                        i,
                        "technologies",
                        techs as any,
                      );
                    }}
                    placeholder="e.g. React, Firebase, TypeScript, Tailwind CSS (press Enter or comma)"
                    compact
                  />

                  <BulletListEditor
                    label="Key Achievements & Features"
                    bullets={activeBullets}
                    onChange={(newBullets) => {
                      updateNestedField<Project>(
                        "projects",
                        i,
                        "bullets",
                        newBullets as any,
                      );
                      updateNestedField<Project>(
                        "projects",
                        i,
                        "description",
                        newBullets.join("\n") as any,
                      );
                    }}
                    placeholder="Accomplished [X], as measured by [Y], by doing [Z] (e.g., Built an automated triage bot handling 500+ daily support tickets)..."
                  />

                  {onAiAssist && (
                    <InlineAiPolishBar
                      busy={aiAssistBusyKey === `project-${i}`}
                      onRun={(action, customPrompt) =>
                        onAiAssist({
                          targetType: "project",
                          index: i,
                          action,
                          customPrompt,
                        })
                      }
                    />
                  )}

                  <details className="group border border-purple-border/60 bg-purple-soft/30 rounded-xl p-3 transition-all">
                    <summary className="cursor-pointer text-xs font-semibold text-purple-soft-foreground flex items-center justify-between select-none">
                      <span className="flex items-center gap-2">
                        <span className="p-1 rounded-md bg-purple/12 text-purple-soft-foreground">
                          <Sparkles size={13} />
                        </span>
                        <span>AI Context &amp; Architecture Notes</span>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-purple-soft/60 text-purple-soft-foreground">
                          Hidden from PDF
                        </span>
                      </span>
                      <span className="text-[11px] text-purple-soft-foreground font-medium group-open:hidden">
                        Click to expand &darr;
                      </span>
                    </summary>
                    <div className="mt-2.5 pt-2 border-t border-purple-border/60">
                      <textarea
                        rows={3}
                        value={proj.context_notes || ""}
                        onChange={(e) =>
                          updateNestedField<Project>(
                            "projects",
                            i,
                            "context_notes",
                            e.target.value as any,
                          )
                        }
                        placeholder="Private notes for AI tailoring & interview prep (e.g. scale, concurrency, architecture trade-offs, challenge solutions)..."
                        className="w-full px-3.5 py-2 text-xs sm:text-sm border border-purple-border rounded-xl bg-card text-foreground-secondary placeholder:text-subtle-foreground focus:outline-none focus:ring-2 focus:ring-purple-border/30 font-sans leading-relaxed"
                      />
                    </div>
                  </details>
                </CollapsibleCard>
              );
            })}

            <AddItemButton
              label="Add Project"
              onClick={() => {
                addArrayItem("projects", {
                  name: "",
                  role: "",
                  url: "",
                  date: "",
                  technologies: [],
                  bullets: [""],
                  description: "",
                  context_notes: "",
                } as Project);
                setProjExpanded((prev) => ({ ...prev, [projCount]: true }));
              }}
            />
          </div>
        </SectionCard>
      );
    }

    if (sectionKey === "certifications") {
      return (
        <SectionCard
          key="certifications"
          icon={<Award size={18} />}
          title={title}
          titleNode={titleNode}
          accentColor="rose"
          isExpanded={sectionsExpanded.certifications}
          onToggle={() => toggleSection("certifications")}
          badge={`${certCount} ${certCount === 1 ? "cert" : "certs"}`}
          headerControls={headerControls}
          action={
            <div className="flex items-center gap-2">
              {certCount > 0 && (
                <button
                  type="button"
                  onClick={toggleAllCert}
                  className="hidden @2xl/section:inline-flex items-center h-7 rounded-full px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
                >
                  {isAllCertExpanded ? "Collapse all" : "Expand all"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  addArrayItem("certifications", {
                    name: "",
                    issuer: "",
                    year: "",
                  } as Certification);
                  setCertExpanded((prev) => ({ ...prev, [certCount]: true }));
                }}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-primary-border hover:bg-primary-soft/40 hover:text-primary-soft-foreground cursor-pointer"
              >
                <Plus size={13} />
                <span className="sr-only @xl/section:not-sr-only">Add Certification</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {formData.certifications?.map((cert, i) => {
              const isItemExpanded = certExpanded[i] === true;

              return (
                <CollapsibleCard
                  key={i}
                  title={cert.name || "Untitled Certification"}
                  subtitle={cert.issuer}
                  themeColor="rose"
                  dateBadge={cert.year || null}
                  isHidden={Boolean(cert.hidden)}
                  onToggleHidden={() =>
                    updateNestedField<Certification>(
                      "certifications",
                      i,
                      "hidden",
                      !cert.hidden,
                    )
                  }
                  isPinned={Boolean(cert.pinned)}
                  onTogglePin={
                    editorMode === "master"
                      ? () =>
                          updateNestedField<Certification>(
                            "certifications",
                            i,
                            "pinned",
                            !cert.pinned,
                          )
                      : undefined
                  }
                  onRemove={() => removeArrayItem("certifications", i)}
                  isExpanded={isItemExpanded}
                  onToggle={() =>
                    setCertExpanded((prev) => ({
                      ...prev,
                      [i]: !isItemExpanded,
                    }))
                  }
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <FormField
                      label="Certification Name"
                      id={`cert-name-${i}`}
                      value={cert.name || ""}
                      placeholder="e.g. AWS Certified Solutions Architect"
                      onChange={(e) =>
                        updateNestedField<Certification>(
                          "certifications",
                          i,
                          "name",
                          e.target.value,
                        )
                      }
                    />
                    <FormField
                      label="Issuing Organization"
                      id={`cert-issuer-${i}`}
                      value={cert.issuer || ""}
                      placeholder="e.g. Amazon Web Services"
                      onChange={(e) =>
                        updateNestedField<Certification>(
                          "certifications",
                          i,
                          "issuer",
                          e.target.value,
                        )
                      }
                    />
                    <FormField
                      label="Year Achieved"
                      id={`cert-year-${i}`}
                      value={cert.year || ""}
                      placeholder="e.g. 2023"
                      onChange={(e) =>
                        updateNestedField<Certification>(
                          "certifications",
                          i,
                          "year",
                          e.target.value,
                        )
                      }
                    />
                  </div>
                </CollapsibleCard>
              );
            })}

            <AddItemButton
              label="Add Certification"
              onClick={() => {
                addArrayItem("certifications", {
                  name: "",
                  issuer: "",
                  year: "",
                } as Certification);
                setCertExpanded((prev) => ({ ...prev, [certCount]: true }));
              }}
            />
          </div>
        </SectionCard>
      );
    }

    if (sectionKey === "languages") {
      return (
        <SectionCard
          key="languages"
          icon={<Languages size={18} />}
          title={title}
          titleNode={titleNode}
          accentColor="teal"
          isExpanded={sectionsExpanded.languages}
          onToggle={() => toggleSection("languages")}
          badge={`${formData.languages?.length || 0} languages`}
          headerControls={headerControls}
        >
          <TagListEditor
            label="Languages & Proficiency"
            id="edit-languages"
            items={Array.isArray(formData.languages) ? formData.languages : []}
            onChange={(newLanguages) => updateField("languages", newLanguages)}
            placeholder="Type a language and press Enter or comma (e.g. English, Mandarin)..."
          />
        </SectionCard>
      );
    }

    // Custom section
    const customSec = customSectionMap.get(sectionKey);
    if (!customSec) return null;

    const entryCount = customSec.entries?.length || 0;
    const customBadge =
      customSec.layout === "tags"
        ? `${customSec.items?.length || 0} items`
        : customSec.layout === "text"
          ? customSec.content?.trim()
            ? "Provided"
            : "Empty"
          : `${entryCount} ${entryCount === 1 ? "entry" : "entries"}`;

    return (
      <SectionCard
        key={customSec.id}
        icon={<Layers size={18} />}
        title={customSec.title}
        titleNode={titleNode}
        accentColor="sky"
        isExpanded={sectionsExpanded[customSec.id] === true}
        onToggle={() => toggleSection(customSec.id)}
        badge={customBadge}
        headerControls={headerControls}
        action={
          customSec.layout === "entries" ? (
            <button
              type="button"
              onClick={() => {
                const nextIdx = entryCount;
                updateCustomSection(customSec.id, (sec) => ({
                  ...sec,
                  entries: [
                    ...(sec.entries || []),
                    {
                      title: "",
                      subtitle: "",
                      location: "",
                      date: "",
                      url: "",
                      bullets: [""],
                      description: "",
                      context_notes: "",
                    },
                  ],
                }));
                setCustomEntryExpanded((prev) => ({
                  ...prev,
                  [`${customSec.id}-${nextIdx}`]: true,
                }));
              }}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-primary-border hover:bg-primary-soft/40 hover:text-primary-soft-foreground cursor-pointer"
            >
              <Plus size={13} />
              <span className="sr-only @xl/section:not-sr-only">Add Entry</span>
            </button>
          ) : undefined
        }
      >
        <div className="space-y-4">
          {/* Custom section settings strip: Interactive Layout Switcher + Always Include toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-muted border border-border/80 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px]">
                Section Type
              </span>
              <div className="inline-flex items-center bg-card p-0.5 rounded-lg border border-border shadow-2xs">
                {(
                  [
                    { id: "entries", label: "Structured Entries" },
                    { id: "tags", label: "Tag List" },
                    { id: "text", label: "Freeform Text" },
                  ] as const
                ).map((opt) => {
                  const active = customSec.layout === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (active) return;
                        updateCustomSection(customSec.id, (sec) =>
                          convertCustomSectionLayout(sec, opt.id),
                        );
                        if (opt.id === "entries") {
                          setCustomEntryExpanded((prev) => ({
                            ...prev,
                            [`${customSec.id}-0`]: true,
                          }));
                        }
                      }}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                        active
                          ? "bg-info text-info-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground hover:bg-surface-raised"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={customSec.always_include !== false}
                onChange={(e) =>
                  updateCustomSection(customSec.id, (sec) => ({
                    ...sec,
                    always_include: e.target.checked,
                  }))
                }
                className="rounded border-border-strong text-info focus:ring-info"
              />
              <span className="font-semibold text-foreground-secondary">
                Always Include in Tailored Resumes
              </span>
              <span className="hidden sm:inline text-[11px] text-subtle-foreground">
                {customSec.always_include !== false
                  ? "(Guaranteed in every tailored resume)"
                  : "(AI includes only if relevant to job)"}
              </span>
            </label>
          </div>

          {customSec.layout === "tags" && (
            <TagListEditor
              label={`${customSec.title} Items`}
              id={`custom-tags-${customSec.id}`}
              items={Array.isArray(customSec.items) ? customSec.items : []}
              onChange={(items) =>
                updateCustomSection(customSec.id, (sec) => ({ ...sec, items }))
              }
              placeholder="Type an item and press Enter or comma..."
            />
          )}

          {customSec.layout === "text" && (
            <FormField
              label={customSec.title}
              id={`custom-text-${customSec.id}`}
              value={customSec.content || ""}
              onChange={(e) =>
                updateCustomSection(customSec.id, (sec) => ({
                  ...sec,
                  content: e.target.value,
                }))
              }
              rows={4}
            />
          )}

          {customSec.layout === "entries" && (
            <div className="space-y-4">
              {(customSec.entries || []).map((entry, i) => {
                const entryKey = `${customSec.id}-${i}`;
                const isItemExpanded = customEntryExpanded[entryKey] === true;
                const activeBullets = normalizeBulletsList(
                  entry.bullets,
                  entry.description,
                );
                const nonEmptyBulletCount = activeBullets.filter((b) =>
                  b.trim(),
                ).length;

                const updateEntry = (patch: Partial<CustomSectionEntry>) => {
                  updateCustomSection(customSec.id, (sec) => {
                    const entries = [...(sec.entries || [])];
                    entries[i] = { ...entries[i], ...patch };
                    return { ...sec, entries };
                  });
                };

                const moveEntry = (from: number, to: number) => {
                  updateCustomSection(customSec.id, (sec) => {
                    const entries = [...(sec.entries || [])];
                    if (to < 0 || to >= entries.length) return sec;
                    const tmp = entries[from];
                    entries[from] = entries[to];
                    entries[to] = tmp;
                    return { ...sec, entries };
                  });
                };

                const removeEntry = (idx: number) => {
                  updateCustomSection(customSec.id, (sec) => {
                    const entries = [...(sec.entries || [])];
                    entries.splice(idx, 1);
                    return { ...sec, entries };
                  });
                };

                return (
                  <CollapsibleCard
                    key={i}
                    title={entry.title || "Untitled Entry"}
                    subtitle={entry.subtitle}
                    themeColor="blue"
                    dateBadge={entry.date || null}
                    metaBadge={
                      nonEmptyBulletCount > 0
                        ? `${nonEmptyBulletCount} ${
                            nonEmptyBulletCount === 1 ? "bullet" : "bullets"
                          }`
                        : undefined
                    }
                    isHidden={Boolean(entry.hidden)}
                    onToggleHidden={() =>
                      updateEntry({ hidden: !entry.hidden })
                    }
                    onRemove={() => removeEntry(i)}
                    onMoveUp={() => moveEntry(i, i - 1)}
                    onMoveDown={() => moveEntry(i, i + 1)}
                    canMoveUp={i > 0}
                    canMoveDown={i < (customSec.entries?.length || 0) - 1}
                    isExpanded={isItemExpanded}
                    onToggle={() =>
                      setCustomEntryExpanded((prev) => ({
                        ...prev,
                        [entryKey]: !isItemExpanded,
                      }))
                    }
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <FormField
                        label="Title / Name"
                        id={`custom-${customSec.id}-title-${i}`}
                        value={entry.title || ""}
                        placeholder="e.g. Paper Title, Award Name, Volunteer Role"
                        onChange={(e) => updateEntry({ title: e.target.value })}
                      />
                      <FormField
                        label="Subtitle / Organization / Venue"
                        id={`custom-${customSec.id}-sub-${i}`}
                        value={entry.subtitle || ""}
                        placeholder="e.g. IEEE Symposium, Red Cross, ACM"
                        onChange={(e) =>
                          updateEntry({ subtitle: e.target.value })
                        }
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <FormField
                        label="Location (optional)"
                        id={`custom-${customSec.id}-loc-${i}`}
                        value={entry.location || ""}
                        placeholder="e.g. Singapore"
                        onChange={(e) =>
                          updateEntry({ location: e.target.value })
                        }
                      />
                      <FormField
                        label="Date / Year"
                        id={`custom-${customSec.id}-date-${i}`}
                        value={entry.date || ""}
                        placeholder="e.g. 2025 or Mar 2024"
                        onChange={(e) => updateEntry({ date: e.target.value })}
                      />
                      <FormField
                        label="URL / Link (optional)"
                        id={`custom-${customSec.id}-url-${i}`}
                        value={entry.url || ""}
                        placeholder="https://..."
                        onChange={(e) => updateEntry({ url: e.target.value })}
                      />
                    </div>

                    <BulletListEditor
                      label="Highlights & Details"
                      bullets={activeBullets}
                      onChange={(newBullets) => {
                        updateEntry({
                          bullets: newBullets,
                          description: newBullets.join("\n"),
                        });
                      }}
                      placeholder="Key outcome, citation details, or impact..."
                    />

                    {onAiAssist && (
                      <InlineAiPolishBar
                        busy={
                          aiAssistBusyKey === `custom-${customSec.id}-${i}`
                        }
                        onRun={(action, customPrompt) =>
                          onAiAssist({
                            targetType: "custom_entry",
                            customSectionId: customSec.id,
                            index: i,
                            action,
                            customPrompt,
                          })
                        }
                      />
                    )}

                    <details className="group border border-purple-border/60 bg-purple-soft/30 rounded-xl p-3 transition-all">
                      <summary className="cursor-pointer text-xs font-semibold text-purple-soft-foreground flex items-center justify-between select-none">
                        <span className="flex items-center gap-2">
                          <span className="p-1 rounded-md bg-purple/12 text-purple-soft-foreground">
                            <Sparkles size={13} />
                          </span>
                          <span>AI Context Notes</span>
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-purple-soft/60 text-purple-soft-foreground">
                            Hidden from PDF
                          </span>
                        </span>
                        <span className="text-[11px] text-purple-soft-foreground font-medium group-open:hidden">
                          Click to expand &darr;
                        </span>
                      </summary>
                      <div className="mt-2.5 pt-2 border-t border-purple-border/60">
                        <textarea
                          rows={2}
                          value={entry.context_notes || ""}
                          onChange={(e) =>
                            updateEntry({ context_notes: e.target.value })
                          }
                          placeholder="Private context for AI tailoring & interview prep..."
                          className="w-full px-3.5 py-2 text-xs sm:text-sm border border-purple-border rounded-xl bg-card text-foreground-secondary placeholder:text-subtle-foreground focus:outline-none focus:ring-2 focus:ring-purple-border/30 font-sans leading-relaxed"
                        />
                      </div>
                    </details>
                  </CollapsibleCard>
                );
              })}

              <AddItemButton
                label={`Add ${customSec.title} Entry`}
                onClick={() => {
                  const nextIdx = entryCount;
                  updateCustomSection(customSec.id, (sec) => ({
                    ...sec,
                    entries: [
                      ...(sec.entries || []),
                      {
                        title: "",
                        subtitle: "",
                        location: "",
                        date: "",
                        url: "",
                        bullets: [""],
                        description: "",
                        context_notes: "",
                      },
                    ],
                  }));
                  setCustomEntryExpanded((prev) => ({
                    ...prev,
                    [`${customSec.id}-${nextIdx}`]: true,
                  }));
                }}
              />
            </div>
          )}
        </div>
      </SectionCard>
    );
  };

  return (
    <>
      {/* Top Controls: Add Section + Global Expand/Collapse */}
      <div className="flex items-center justify-between gap-2 px-1 pb-1">
        <button
          type="button"
          onClick={() => setIsAddSectionOpen((prev) => !prev)}
          className="inline-flex h-8 items-center gap-1 rounded-full border border-border/70 bg-card px-3 text-xs font-semibold text-foreground-secondary transition-colors hover:border-primary-border hover:bg-primary-soft/40 hover:text-primary-soft-foreground cursor-pointer"
        >
          <Plus size={14} />
          <span>Add Section</span>
        </button>

        <button
          type="button"
          onClick={toggleAllSections}
          className="inline-flex h-8 items-center rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground cursor-pointer"
        >
          {isAllSectionsExpanded
            ? "Collapse all"
            : "Expand all"}
        </button>
      </div>

      {/* Add / Restore Section Drawer */}
      {isAddSectionOpen && (
        <div className="bg-card rounded-2xl border border-border shadow-sm p-5 space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Add or Restore Resume Section
              </h3>
              <p className="text-xs text-muted-foreground">
                Create a custom section or restore a previously removed optional section.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAddSectionOpen(false)}
              className="p-1.5 text-subtle-foreground hover:text-foreground-secondary hover:bg-surface-raised rounded-lg cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          {removedOptionalKeys.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Restore Removed Optional Sections
              </div>
              <div className="flex flex-wrap gap-2">
                {removedOptionalKeys.map((key) => {
                  const hint = getSavedHintForOptional(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleRestoreOptionalSection(key)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-success-soft text-success-soft-foreground border border-success-border hover:bg-success/12 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={12} />
                      <span>{PREDEFINED_SECTION_LABELS[key]}</span>
                      {hint && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-success-soft/70 text-success-soft-foreground">
                          {hint}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Quick-Start Custom Sections
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {CUSTOM_SECTION_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.title}
                  type="button"
                  onClick={() =>
                    handleAddCustomSection(tpl.title, tpl.layout, true)
                  }
                  className="text-left p-2.5 rounded-xl border border-border hover:border-blue/50 hover:bg-blue-soft/40 transition-all cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground-secondary">
                      {tpl.title}
                    </span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-surface-raised text-muted-foreground capitalize">
                      {tpl.layout}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-1">
                    {tpl.description}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-border space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Or Create Blank Custom Section
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                placeholder="Section title e.g. Research Grants"
                className="px-3 py-2 text-xs sm:text-sm border border-border rounded-xl bg-card text-foreground-secondary focus:outline-none focus:ring-2 focus:ring-blue-border focus:border-blue/50"
              />
              <select
                value={newSectionLayout}
                onChange={(e) =>
                  setNewSectionLayout(e.target.value as CustomSectionLayout)
                }
                className="px-3 py-2 text-xs sm:text-sm border border-border rounded-xl bg-card text-foreground-secondary focus:outline-none focus:ring-2 focus:ring-blue-border focus:border-blue/50"
              >
                <option value="entries">
                  Structured Entries (title, subtitle, date, URL, bullets)
                </option>
                <option value="tags">Simple Tag List (like Skills)</option>
                <option value="text">Freeform Text Block (like Summary)</option>
              </select>
              <button
                type="button"
                disabled={!newSectionTitle.trim()}
                onClick={() =>
                  handleAddCustomSection(
                    newSectionTitle.trim(),
                    newSectionLayout,
                    newSectionAlwaysInclude,
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-foreground bg-blue hover:bg-blue/90 disabled:opacity-40 rounded-xl shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus size={14} />
                <span>Create Custom Section</span>
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={newSectionAlwaysInclude}
                onChange={(e) => setNewSectionAlwaysInclude(e.target.checked)}
                className="rounded border-border-strong text-blue focus:ring-blue"
              />
              <span>
                Always include in tailored resumes (uncheck to let AI include only if relevant)
              </span>
            </label>
          </div>
        </div>
      )}

      {/* Personal Info (Core Header — cannot be removed) */}
      <SectionCard
        icon={<User size={18} />}
        title="Personal Information"
        accentColor="slate"
        isExpanded={sectionsExpanded.personal}
        onToggle={() => toggleSection("personal")}
        badge={
          formData.name
            ? `${formData.name}${formData.location && !formData.hide_location ? ` • ${formData.location}` : ""}`
            : "Empty"
        }
        headerControls={
          <span
            className="p-1.5 text-subtle-foreground"
            title="Core section (cannot be removed)"
          >
            <Lock size={12} />
          </span>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField
              label="Full Name"
              id="edit-name"
              value={formData.name || ""}
              onChange={(e) => updateField("name", e.target.value)}
            />
            <FormField
              label="Target Headline / Professional Title (optional)"
              id="edit-professional-title"
              value={formData.professional_title || ""}
              placeholder="e.g. Senior Full-Stack Engineer"
              onChange={(e) => updateField("professional_title", e.target.value)}
            />
            <FormField
              label="Email"
              id="edit-email"
              type="email"
              value={formData.email || ""}
              onChange={(e) => updateField("email", e.target.value)}
            />
            <FormField
              label="Header Note / Work Auth (optional)"
              id="edit-header-note"
              value={formData.header_note || ""}
              placeholder="e.g. Singapore Citizen • Available Immediately"
              onChange={(e) => updateField("header_note", e.target.value)}
            />
            <div className="space-y-1.5">
              <FormField
                label="Phone"
                id="edit-phone"
                type="tel"
                value={formData.phone || ""}
                onChange={(e) => updateField("phone", e.target.value)}
              />
              <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(formData.hide_phone)}
                  onChange={(e) => updateField("hide_phone", e.target.checked)}
                  className="rounded border-border-strong text-foreground-secondary"
                />
                <span>Hide phone from PDF</span>
              </label>
            </div>
            <div className="space-y-1.5">
              <FormField
                label="Location"
                id="edit-location"
                value={formData.location || ""}
                onChange={(e) => updateField("location", e.target.value)}
              />
              <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(formData.hide_location)}
                  onChange={(e) =>
                    updateField("hide_location", e.target.checked)
                  }
                  className="rounded border-border-strong text-foreground-secondary"
                />
                <span>Hide location from PDF</span>
              </label>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Online Profiles & Links (Customizable Optional Header Section) */}
      {!hiddenSections.has("links") && (() => {
        const editableLinks = normalizeLinksList(formData.links, true);
        const validLinksCount = normalizeLinksList(formData.links, false).length;

        const commitLinks = (nextLinks: ResumeLinkItem[]) => {
          updateField("links", nextLinks);
        };

        const addLinkItem = (label: string = "") => {
          const next = [
            ...editableLinks,
            {
              id: `link_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              label,
              url: "",
            },
          ];
          commitLinks(next);
          setSectionsExpanded((prev) => ({ ...prev, links: true }));
        };

        const updateLinkAt = (idx: number, patch: Partial<ResumeLinkItem>) => {
          const next = editableLinks.map((item, i) =>
            i === idx ? { ...item, ...patch } : item,
          );
          commitLinks(next);
        };

        const moveLinkAt = (idx: number, dir: "up" | "down") => {
          const targetIdx = dir === "up" ? idx - 1 : idx + 1;
          if (targetIdx < 0 || targetIdx >= editableLinks.length) return;
          const next = [...editableLinks];
          const tmp = next[idx];
          next[idx] = next[targetIdx];
          next[targetIdx] = tmp;
          commitLinks(next);
        };

        const removeLinkAt = (idx: number) => {
          const next = editableLinks.filter((_, i) => i !== idx);
          commitLinks(next);
        };

        const existingLabelsLower = new Set(
          editableLinks.map((l) => l.label.trim().toLowerCase()),
        );

        return (
          <SectionCard
            icon={<Globe size={18} />}
            title="Online Profiles & Links"
            accentColor="sky"
            isExpanded={sectionsExpanded.links}
            onToggle={() => toggleSection("links")}
            badge={`${validLinksCount} ${validLinksCount === 1 ? "link" : "links"}`}
            action={
              <button
                type="button"
                onClick={() => addLinkItem("")}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground-secondary transition-colors hover:border-primary-border hover:bg-primary-soft/40 hover:text-primary-soft-foreground cursor-pointer"
              >
                <Plus size={13} />
                <span className="sr-only @xl/section:not-sr-only">Add Link</span>
              </button>
            }
            headerControls={
              <button
                type="button"
                onClick={() => handleRemoveSection("links")}
                className="p-1.5 rounded-lg text-subtle-foreground hover:text-danger hover:bg-danger-soft transition-colors cursor-pointer"
                title="Remove Online Profiles & Links from Resume (saved URLs are preserved)"
              >
                <Trash2 size={13} />
              </button>
            }
          >
            <div className="space-y-3">
              {editableLinks.length === 0 ? (
                <div className="text-center py-4 px-3 rounded-xl border border-dashed border-border bg-muted/60 text-xs text-muted-foreground">
                  No profile links added yet. Pick a preset below or add a custom link.
                </div>
              ) : (
                editableLinks.map((item, idx) => {
                  const trimmedUrl = item.url.trim();
                  const hasValidUrl =
                    trimmedUrl !== "" &&
                    trimmedUrl.toUpperCase() !== "NA" &&
                    trimmedUrl.toUpperCase() !== "N/A";
                  const lowerLabel = item.label.trim().toLowerCase();
                  const presetMatch = LINK_PRESETS.find(
                    (p) => p.label.toLowerCase() === lowerLabel,
                  );

                  return (
                    <div
                      key={item.id || idx}
                      className="bg-muted/70 border border-border/80 rounded-xl p-3 focus-within:bg-card focus-within:border-info/50 focus-within:ring-2 focus-within:ring-info-border transition-all space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-foreground-secondary">
                          <span className="p-1 rounded-md bg-info/12 text-info-soft-foreground">
                            {lowerLabel.includes("linkedin") ? (
                              <Linkedin size={13} />
                            ) : lowerLabel.includes("github") ? (
                              <Github size={13} />
                            ) : (
                              <Globe size={13} />
                            )}
                          </span>
                          <span>{item.label.trim() || `Link ${idx + 1}`}</span>
                        </div>

                        <div className="flex items-center gap-1">
                          {hasValidUrl && (
                            <a
                              href={normalizeLinkHref(trimmedUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-info hover:text-info-soft-foreground hover:underline mr-1"
                              title={`Open ${item.label || "link"} in new tab`}
                            >
                              <span>Test</span>
                              <ExternalLink size={11} />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveLinkAt(idx, "up")}
                            className="p-1 rounded-md text-subtle-foreground hover:text-foreground-secondary hover:bg-border/60 disabled:opacity-25 cursor-pointer disabled:cursor-default"
                            title="Move link up"
                          >
                            <MoveUp size={12} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === editableLinks.length - 1}
                            onClick={() => moveLinkAt(idx, "down")}
                            className="p-1 rounded-md text-subtle-foreground hover:text-foreground-secondary hover:bg-border/60 disabled:opacity-25 cursor-pointer disabled:cursor-default"
                            title="Move link down"
                          >
                            <MoveDown size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeLinkAt(idx)}
                            className="p-1 rounded-md text-subtle-foreground hover:text-danger hover:bg-danger-soft cursor-pointer"
                            title="Delete link"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) =>
                            updateLinkAt(idx, { label: e.target.value })
                          }
                          placeholder="Label (e.g. LinkedIn, Scholar)"
                          className="px-3 py-2 text-xs sm:text-sm bg-card border border-border rounded-lg text-foreground-secondary placeholder:text-subtle-foreground focus:outline-none focus:border-info font-medium"
                        />
                        <input
                          type="text"
                          value={item.url}
                          onChange={(e) =>
                            updateLinkAt(idx, { url: e.target.value })
                          }
                          placeholder={
                            presetMatch?.placeholder ||
                            "https://... or handle/domain"
                          }
                          className="sm:col-span-2 px-3 py-2 text-xs sm:text-sm bg-card border border-border rounded-lg text-foreground-secondary placeholder:text-subtle-foreground focus:outline-none focus:border-info font-mono"
                        />
                      </div>
                    </div>
                  );
                })
              )}

              {/* Quick Preset Chips + Custom Link Add */}
              <div className="pt-2 border-t border-border space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-subtle-foreground mr-1">
                    Quick Add:
                  </span>
                  {LINK_PRESETS.filter(
                    (p) => !existingLabelsLower.has(p.label.toLowerCase()),
                  ).map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => addLinkItem(preset.label)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-surface-raised hover:bg-info-soft text-foreground-secondary hover:text-info-soft-foreground border border-border hover:border-info-border transition-colors cursor-pointer"
                    >
                      <Plus size={11} />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => addLinkItem("")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-info-soft hover:bg-info/12 text-info-soft-foreground border border-info-border transition-colors cursor-pointer"
                  >
                    <Plus size={11} />
                    <span>Custom Link</span>
                  </button>
                </div>
              </div>
            </div>
          </SectionCard>
        );
      })()}

      {/* Dynamic Body Sections in section_order */}
      {visibleBodyOrder.map((sectionKey, idx) =>
        renderBodySection(sectionKey, idx),
      )}

      {/* Bottom quick Add Section button */}
      {!isAddSectionOpen && (
        <div className="pt-1">
          <AddItemButton
            label="Add a section"
            onClick={() => setIsAddSectionOpen(true)}
          />
        </div>
      )}
    </>
  );
}
