"use client";

import {
  ResumeThemeConfig,
  ResumeStyleSetting,
  FontFamilyOption,
  FontSizeScaleOption,
  LineSpacingOption,
  HeaderStyleOption,
  SkillsLayoutOption,
  MarginsOption,
  HeadingStyleOption,
} from "@/types";
import { RESUME_PRESETS } from "@/lib/resume-presets";
import {
  Check,
  Palette,
  Type,
  Layout,
  Loader2,
  Sparkles,
  Trash2,
  Plus,
  Bookmark,
  Layers,
} from "lucide-react";

interface ResumeStyleSidebarProps {
  theme: ResumeThemeConfig;
  onThemeChange: (updater: (prev: ResumeThemeConfig) => ResumeThemeConfig) => void;
  savedPresets: ResumeStyleSetting[];
  selectedPersonaId: string | null;
  onSelectPersona: (preset: ResumeStyleSetting) => void;
  onActivatePersona: (preset: ResumeStyleSetting) => void;
  onDeletePersona: (id: string, name: string) => void;
  onSaveAsNewPersona: (name: string) => void;
  isSavingPersona: boolean;
  /**
   * Master mode: full persona management (select / activate / delete / save).
   * Tailored mode: personas are read-only "apply a copy" sources — activating
   * or deleting global personas is not allowed from a per-resume context.
   */
  showPersonaManagement?: boolean;
}

const HEADING_STYLE_OPTIONS: {
  id: HeadingStyleOption;
  label: string;
  desc: string;
}[] = [
  { id: "underline", label: "Full Underline", desc: "Classic rule beneath heading" },
  { id: "left_bar", label: "Left Pillar Bar", desc: "Modern vertical accent bar" },
  { id: "shaded_pill", label: "Shaded Pill", desc: "Pastel background box" },
  { id: "borderless", label: "Borderless Minimal", desc: "Clean typography-only" },
];

/**
 * Reusable "Design & Style" control panels shared by the master Resume Studio
 * and the per-job Tailored Resume Studio. Fully controlled: all theme mutations
 * flow up through `onThemeChange`; all persona persistence flows through the
 * provided callbacks.
 */
export default function ResumeStyleSidebar({
  theme,
  onThemeChange,
  savedPresets,
  selectedPersonaId,
  onSelectPersona,
  onActivatePersona,
  onDeletePersona,
  onSaveAsNewPersona,
  isSavingPersona,
  showPersonaManagement = true,
}: ResumeStyleSidebarProps) {
  const setPresetCustom = (
    patch: Partial<ResumeThemeConfig["layout"]>
  ) => {
    onThemeChange((prev) => ({
      ...prev,
      preset: "custom",
      layout: { ...prev.layout, ...patch },
    }));
  };

  const updateColor = (
    key: keyof ResumeThemeConfig["colors"],
    value: string
  ) => {
    onThemeChange((prev) => ({
      ...prev,
      preset: "custom",
      colors: { ...prev.colors, [key]: value },
    }));
  };

  return (
    <div className="space-y-4">
      {/* Saved Personas & Custom Profiles */}
      <div className="bg-card rounded-2xl border border-border p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between text-foreground font-semibold">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-violet" />
            <span>Saved Personas &amp; Styles</span>
          </div>
          <span className="text-[11px] text-subtle-foreground font-normal">
            {savedPresets.length} saved
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {showPersonaManagement
            ? "Save distinct styling personas for different roles or industries, and switch between them anytime."
            : "Apply a saved persona as a starting point. It is copied into this resume only — your global default stays untouched."}
        </p>

        {savedPresets.length > 0 && (
          <div className="space-y-2.5 pt-1 max-h-80 overflow-y-auto custom-scrollbar pr-1">
            {savedPresets.map((sp) => {
              const isActive = showPersonaManagement && sp.is_active;
              const isSelected = selectedPersonaId === sp.id;
              return (
                <div
                  key={sp.id}
                  onClick={() => onSelectPersona(sp)}
                  className={`p-3.5 rounded-xl border text-xs transition-all cursor-pointer ${
                    isActive
                      ? "border-success/50 bg-success-soft/25 shadow-xs ring-1 ring-success-border/40"
                      : isSelected
                      ? "border-violet/50 bg-violet-soft/40 shadow-xs ring-1 ring-violet-border/30"
                      : "border-border hover:border-border-strong hover:bg-muted/80 bg-card"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-foreground text-sm truncate">
                          {sp.name}
                        </span>
                        {isActive && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-success text-success-foreground shadow-xs">
                            <Check className="w-3 h-3 stroke-[2.5]" />
                            <span>Active Default</span>
                          </span>
                        )}
                        {isSelected && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-violet/12 text-violet-soft-foreground border border-violet-border">
                            Live View
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="capitalize font-medium text-muted-foreground">
                          {sp.preset}
                        </span>
                        {sp.theme_config?.typography?.fontFamily && (
                          <>
                            <span>•</span>
                            <span className="text-subtle-foreground capitalize">
                              {sp.theme_config.typography.fontFamily}
                            </span>
                          </>
                        )}
                        {sp.theme_config?.colors?.primary && (
                          <>
                            <span>•</span>
                            <span
                              className="w-2.5 h-2.5 rounded-full inline-block border border-border-strong shadow-2xs"
                              style={{
                                backgroundColor: sp.theme_config.colors.primary,
                              }}
                              title={sp.theme_config.colors.primary}
                            />
                          </>
                        )}
                      </div>
                    </div>

                    {showPersonaManagement && (
                      <div
                        className="flex items-center gap-2 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!sp.is_active ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onActivatePersona(sp);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-success-foreground bg-success hover:bg-success/90 active:bg-success/80 shadow-xs hover:shadow transition-all cursor-pointer"
                            title="Set this persona as active default for job resumes & Re-apply Style"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            <span>Set as Active</span>
                          </button>
                        ) : (
                          <div className="text-[11px] font-medium text-success-soft-foreground bg-success-soft/90 px-2.5 py-1 rounded-lg border border-success-border/60 select-none">
                            Active Default
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (sp.id) onDeletePersona(sp.id, sp.name);
                          }}
                          className="p-1.5 text-subtle-foreground hover:text-danger hover:bg-danger-soft rounded-lg transition-colors cursor-pointer"
                          title="Delete Persona"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {showPersonaManagement && (
          <SavePersonaInput
            onSave={onSaveAsNewPersona}
            isSaving={isSavingPersona}
          />
        )}
      </div>

      {/* Preset Cards */}
      <div className="bg-card rounded-2xl border border-border p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 text-foreground font-semibold">
          <Sparkles className="w-4 h-4 text-blue" />
          <span>Preset Styles</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Pick a pre-configured ATS template as a baseline, then customize any
          parameter below.
        </p>

        <div className="grid grid-cols-1 gap-2.5 pt-1">
          {RESUME_PRESETS.map((preset) => {
            const isSelected = theme.preset === preset.id;
            return (
              <button
                key={preset.id}
                onClick={() => onThemeChange(() => JSON.parse(JSON.stringify(preset.config)))}
                type="button"
                className={`flex items-start gap-3 p-3 text-left rounded-xl border transition-all ${
                  isSelected
                    ? "border-blue bg-blue-soft/50 shadow-sm"
                    : "border-border hover:border-border-strong hover:bg-muted/50"
                }`}
              >
                <div
                  className="w-4 h-4 rounded-full mt-0.5 shrink-0 border border-black/10 shadow-inner"
                  style={{ backgroundColor: preset.accentColor }}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-foreground">
                      {preset.name}
                    </span>
                    {isSelected && <Check className="w-4 h-4 text-blue" />}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-snug line-clamp-2">
                    {preset.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Color Palette */}
      <div className="bg-card rounded-2xl border border-border p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-foreground font-semibold">
          <Palette className="w-4 h-4 text-primary" />
          <span>Color Palette</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <ColorField
            label="Primary Accent (Titles/Name)"
            value={theme.colors.primary}
            onChange={(v) => updateColor("primary", v)}
          />
          <ColorField
            label="Secondary (Roles/Subtitles)"
            value={theme.colors.secondary}
            onChange={(v) => updateColor("secondary", v)}
          />
          <ColorField
            label="Body Text Color"
            value={theme.colors.text}
            onChange={(v) => updateColor("text", v)}
          />
          <ColorField
            label="Muted / Dates Text"
            value={theme.colors.light}
            onChange={(v) => updateColor("light", v)}
          />
          <div className="sm:col-span-2">
            <ColorField
              label="Divider Rules Color"
              value={theme.colors.divider}
              onChange={(v) => updateColor("divider", v)}
            />
          </div>
        </div>
      </div>

      {/* Typography */}
      <div className="bg-card rounded-2xl border border-border p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-foreground font-semibold">
          <Type className="w-4 h-4 text-success" />
          <span>Typography</span>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block text-foreground-secondary font-medium mb-1">
              Standard ATS Font Family
            </label>
            <select
              value={theme.typography.fontFamily}
              onChange={(e) =>
                onThemeChange((prev) => ({
                  ...prev,
                  preset: "custom",
                  typography: {
                    ...prev.typography,
                    fontFamily: e.target.value as FontFamilyOption,
                  },
                }))
              }
              className="w-full px-3 py-2 border border-border-strong rounded-lg bg-card text-foreground-secondary text-xs focus:outline-none focus:ring-2 focus:ring-blue font-medium"
            >
              <option value="Helvetica">Helvetica / Arial (Universal Sans-Serif)</option>
              <option value="Times-Roman">Times New Roman (Classic Editorial Serif)</option>
              <option value="Courier">Courier (Monospace Technical)</option>
            </select>
          </div>

          <div>
            <label className="block text-foreground-secondary font-medium mb-1">
              Font Sizing Scale
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(["compact", "normal", "spacious"] as FontSizeScaleOption[]).map(
                (scale) => (
                  <button
                    key={scale}
                    type="button"
                    onClick={() =>
                      onThemeChange((prev) => ({
                        ...prev,
                        preset: "custom",
                        typography: {
                          ...prev.typography,
                          fontSizeScale: scale,
                        },
                      }))
                    }
                    className={`py-1.5 px-2 rounded-lg border font-medium capitalize text-center ${
                      theme.typography.fontSizeScale === scale
                        ? "border-blue bg-blue-soft text-blue-soft-foreground font-semibold"
                        : "border-border text-foreground-secondary hover:bg-muted"
                    }`}
                  >
                    {scale}
                  </button>
                )
              )}
            </div>
          </div>

          <div>
            <label className="block text-foreground-secondary font-medium mb-1">
              Line Spacing
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(["tight", "normal", "relaxed"] as LineSpacingOption[]).map(
                (spacing) => (
                  <button
                    key={spacing}
                    type="button"
                    onClick={() =>
                      onThemeChange((prev) => ({
                        ...prev,
                        preset: "custom",
                        typography: {
                          ...prev.typography,
                          lineSpacing: spacing,
                        },
                      }))
                    }
                    className={`py-1.5 px-2 rounded-lg border font-medium capitalize text-center ${
                      theme.typography.lineSpacing === spacing
                        ? "border-blue bg-blue-soft text-blue-soft-foreground font-semibold"
                        : "border-border text-foreground-secondary hover:bg-muted"
                    }`}
                  >
                    {spacing}
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Section Heading Style */}
      <div className="bg-card rounded-2xl border border-border p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-foreground font-semibold">
          <Layers className="w-4 h-4 text-warning" />
          <span>Section Heading Style</span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          {HEADING_STYLE_OPTIONS.map((styleOpt) => {
            const isSelected =
              (theme.layout.headingStyle || "underline") === styleOpt.id;
            return (
              <button
                key={styleOpt.id}
                type="button"
                onClick={() => setPresetCustom({ headingStyle: styleOpt.id })}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  isSelected
                    ? "border-warning bg-warning-soft/60 shadow-xs"
                    : "border-border hover:border-border-strong hover:bg-muted/50"
                }`}
              >
                <div className="font-semibold text-foreground">
                  {styleOpt.label}
                </div>
                <div className="text-[10px] text-muted-foreground mt-0.5 leading-tight">
                  {styleOpt.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Layout & Structure */}
      <div className="bg-card rounded-2xl border border-border p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-foreground font-semibold">
          <Layout className="w-4 h-4 text-purple" />
          <span>Layout &amp; Dividers</span>
        </div>

        <div className="space-y-3 text-xs">
          {/* Header Style & Layout */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-foreground-secondary font-medium">
                Header Style &amp; Layout
              </label>
              <span className="text-[10px] text-subtle-foreground">ATS Compliant</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  "stacked_left",
                  "stacked_center",
                  "split_twocol",
                ] as HeaderStyleOption[]
              ).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() =>
                    setPresetCustom({
                      headerStyle: option,
                      headerAlignment:
                        option === "stacked_center" ? "center" : "left",
                    })
                  }
                  className={`py-1.5 px-2 rounded-lg border font-medium text-center text-[11px] ${
                    (theme.layout.headerStyle ||
                      (theme.layout.headerAlignment === "center"
                        ? "stacked_center"
                        : "stacked_left")) === option
                      ? "border-blue bg-blue-soft text-blue-soft-foreground font-semibold"
                      : "border-border text-foreground-secondary hover:bg-muted"
                  }`}
                >
                  {option === "stacked_left"
                    ? "Stacked Left"
                    : option === "stacked_center"
                    ? "Centered"
                    : "Split 2-Col"}
                </button>
              ))}
            </div>
          </div>

          {/* Target Professional Title */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-foreground-secondary font-medium">
                Target Professional Title
              </label>
              <span className="text-[10px] text-subtle-foreground">Optional subtitle</span>
            </div>
            <input
              type="text"
              value={theme.layout.professionalTitle || ""}
              onChange={(e) =>
                setPresetCustom({ professionalTitle: e.target.value })
              }
              placeholder="e.g. Senior Full Stack Engineer"
              className="w-full px-2.5 py-1.5 border border-border rounded-lg text-xs bg-card text-foreground-secondary placeholder-subtle-foreground focus:outline-none focus:ring-1 focus:ring-blue"
            />
          </div>

          {/* Skills Layout */}
          <div>
            <label className="block text-foreground-secondary font-medium mb-1">
              Skills Display Layout
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(["grid_3col", "inline_wrap"] as SkillsLayoutOption[]).map(
                (option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setPresetCustom({ skillsLayout: option })}
                    className={`py-1.5 px-3 rounded-lg border font-medium ${
                      theme.layout.skillsLayout === option
                        ? "border-blue bg-blue-soft text-blue-soft-foreground font-semibold"
                        : "border-border text-foreground-secondary hover:bg-muted"
                    }`}
                  >
                    {option === "grid_3col" ? "3-Column Grid" : "Inline Bullet Tags"}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Page Margins */}
          <div>
            <label className="block text-foreground-secondary font-medium mb-1">
              Page Margins
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(["compact", "normal", "wide"] as MarginsOption[]).map((margin) => (
                <button
                  key={margin}
                  type="button"
                  onClick={() => setPresetCustom({ margins: margin })}
                  className={`py-1.5 px-2 rounded-lg border font-medium capitalize text-center ${
                    theme.layout.margins === margin
                      ? "border-blue bg-blue-soft text-blue-soft-foreground font-semibold"
                      : "border-border text-foreground-secondary hover:bg-muted"
                  }`}
                >
                  {margin}
                </button>
              ))}
            </div>
          </div>

          {/* Dividers */}
          <div className="pt-2 border-t border-border flex items-center justify-between">
            <div>
              <span className="font-medium text-foreground-secondary">
                Section Divider Lines
              </span>
              <p className="text-[11px] text-subtle-foreground">
                Render clean horizontal rules between resume sections
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={theme.layout.showDividers}
                onChange={(e) =>
                  setPresetCustom({ showDividers: e.target.checked })
                }
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-border peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-card after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue" />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label className="block text-foreground-secondary font-medium mb-1">{label}</label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-8 h-8 rounded border border-border-strong cursor-pointer p-0.5 bg-card"
        />
        <span className="text-muted-foreground font-mono text-xs uppercase">
          {value}
        </span>
      </div>
    </div>
  );
}

function SavePersonaInput({
  onSave,
  isSaving,
}: {
  onSave: (name: string) => void;
  isSaving: boolean;
}) {
  return (
    <div className="pt-2 border-t border-border flex items-center gap-2">
      <input
        type="text"
        id="new-persona-name"
        placeholder="Persona name e.g. Frontend Tech Lead"
        className="flex-1 px-2.5 py-1.5 border border-border rounded-lg text-xs bg-card text-foreground-secondary placeholder-subtle-foreground focus:outline-none focus:ring-1 focus:ring-violet"
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            const input = e.currentTarget;
            if (input.value.trim()) {
              onSave(input.value.trim());
              input.value = "";
            }
          }
        }}
      />
      <button
        type="button"
        disabled={isSaving}
        onClick={() => {
          const input = document.getElementById(
            "new-persona-name"
          ) as HTMLInputElement | null;
          if (input?.value.trim()) {
            onSave(input.value.trim());
            input.value = "";
          }
        }}
        className="px-3 py-1.5 text-xs font-semibold text-violet-foreground bg-violet hover:bg-violet/90 disabled:opacity-50 rounded-lg shadow-xs transition-colors flex items-center gap-1 shrink-0"
      >
        {isSaving ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Plus className="w-3.5 h-3.5" />
        )}
        <span>Save New</span>
      </button>
    </div>
  );
}
