"use client";

import {
  Resume,
  Education,
  Experience,
  Project,
  Certification,
  Links,
} from "@/types";
import {
  User,
  Mail,
  Phone,
  MapPin,
  Linkedin,
  Github,
  Globe,
  Briefcase,
  GraduationCap,
  FolderOpen,
  Award,
  Languages,
  Pencil,
  Save,
  X,
  Download,
  Plus,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import { useState, useEffect, ChangeEvent } from "react";
import { toast } from "sonner";

interface ProfileClientProps {
  initialData: Resume;
}

import {
  SectionCard,
  SkillTag,
  TimelineItem,
} from "../resume/ResumeFormUI";
import { ResumeFormFields } from "../resume/ResumeFormFields";
import { normalizeLinkHref, normalizeLinksList } from "@/lib/resume-sections";

// --- Main Component ---

export default function ProfileClient({ initialData }: ProfileClientProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState<Resume>(initialData);
  const [isSaving, setIsSaving] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Reset form when exiting edit mode
  const handleCancel = () => {
    setFormData(initialData);
    setIsEditing(false);
  };

  // --- Field change handlers ---
  const updateField = (field: keyof Resume, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const updateNestedField = <T extends object>(
    section: keyof Resume,
    index: number,
    field: keyof T,
    value: any,
  ) => {
    setFormData((prev) => {
      const arr = [...(prev[section] as any[])];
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
      const arr = [...(prev[section] as any[])];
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
      [section]: [...(prev[section] as any[]), template],
    }));
  };

  const removeArrayItem = (section: keyof Resume, index: number) => {
    setFormData((prev) => {
      const arr = [...(prev[section] as any[])];
      arr.splice(index, 1);
      return { ...prev, [section]: arr };
    });
  };

  // --- Save to Supabase ---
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

      const response = await fetch("/api/base-resume", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cleanData),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => null);
        throw new Error(err?.error || `Save failed (${response.status})`);
      }

      toast.success("Profile saved successfully!");
      setIsEditing(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setIsSaving(false);
    }
  };

  // --- Generate & Download PDF ---
  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const {
        id,
        created_at,
        parsed_at,
        last_updated,
        resume_link,
        ...cleanData
      } = formData;

      const response = await fetch("/api/generate-resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cleanData),
      });

      if (!response.ok) {
        throw new Error(`PDF generation failed (${response.status})`);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${formData.name?.replace(/\s+/g, "_") || "resume"}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success("Resume PDF downloaded!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate PDF");
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // --- View Mode ---
  if (!isEditing) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">

        {/* Hero Header */}
        <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
          <div className="h-16 border-b border-hero-primary-border bg-linear-to-r from-hero-primary-start via-hero-primary-mid to-hero-primary-end mb-4" />
          <div className="px-6 pb-6 -mt-8">
            <div className="flex items-end justify-between">
              <div className="flex items-end gap-4">
                <div className="w-20 h-20 rounded-xl bg-linear-to-br from-primary to-violet flex items-center justify-center shadow-lg border-4 border-card">
                  <span className="text-primary-foreground text-2xl font-bold">
                    {formData.name
                      ?.split(" ")
                      .map((n) => n[0])
                      .join("")
                      .toUpperCase()
                      .slice(0, 2) || "?"}
                  </span>
                </div>
                <div className="pb-1">
                  <h1 className="text-2xl font-bold text-foreground">
                    {formData.name}
                  </h1>
                  <div className="flex items-center gap-4 mt-1 text-sm text-muted-foreground">
                    {formData.email && (
                      <span className="flex items-center gap-1">
                        <Mail size={13} /> {formData.email}
                      </span>
                    )}
                    {formData.phone && (
                      <span className="flex items-center gap-1">
                        <Phone size={13} /> {formData.phone}
                      </span>
                    )}
                    {formData.location && (
                      <span className="flex items-center gap-1">
                        <MapPin size={13} /> {formData.location}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 pb-1">
                <button
                  onClick={() => setIsEditing(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-foreground-secondary bg-card border border-border rounded-lg hover:bg-muted hover:border-border-strong transition-all shadow-sm"
                >
                  <Pencil size={14} /> Edit
                </button>
                <button
                  onClick={handleDownloadPdf}
                  disabled={isGeneratingPdf}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-primary-foreground bg-primary rounded-lg hover:bg-primary/90 transition-all shadow-sm disabled:opacity-50"
                >
                  {isGeneratingPdf ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  {isGeneratingPdf ? "Generating..." : "Download PDF"}
                </button>
              </div>
            </div>

            {/* Social Links */}
            {(() => {
              const profileLinks = normalizeLinksList(formData.links);
              if (profileLinks.length === 0) return null;
              return (
                <div className="flex flex-wrap items-center gap-2 mt-4">
                  {profileLinks.map((item, idx) => {
                    const lower = item.label.toLowerCase();
                    return (
                      <a
                        key={item.id || idx}
                        href={normalizeLinkHref(item.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-muted-foreground bg-muted rounded-lg hover:bg-surface-raised border border-border transition-all"
                      >
                        {lower.includes("linkedin") ? (
                          <Linkedin size={13} />
                        ) : lower.includes("github") ? (
                          <Github size={13} />
                        ) : (
                          <Globe size={13} />
                        )}{" "}
                        {item.label || item.url}
                      </a>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Summary */}
        {formData.summary && (
          <SectionCard
            icon={<Sparkles size={18} />}
            title="Professional Summary"
          >
            <p className="text-sm text-muted-foreground leading-relaxed">
              {formData.summary}
            </p>
          </SectionCard>
        )}

        {/* Skills */}
        {formData.skills && formData.skills.length > 0 && (
          <SectionCard icon={<Sparkles size={18} />} title="Skills">
            <div className="flex flex-wrap gap-2">
              {formData.skills.map((skill) => (
                <SkillTag key={skill} skill={skill} />
              ))}
            </div>
          </SectionCard>
        )}

        {/* Experience */}
        {formData.experience && formData.experience.length > 0 && (
          <SectionCard icon={<Briefcase size={18} />} title="Experience">
            <div className="space-y-0">
              {formData.experience.map((exp, i) => (
                <TimelineItem
                  key={i}
                  title={`${exp.job_title}${exp.company ? ` at ${exp.company}` : ""}`}
                  subtitle={exp.location || undefined}
                  meta={
                    exp.start_date
                      ? `${exp.start_date} — ${exp.end_date || "Present"}`
                      : undefined
                  }
                  description={
                    exp.description ||
                    (exp.bullets && exp.bullets.length > 0
                      ? exp.bullets.join("\n")
                      : undefined)
                  }
                />
              ))}
            </div>
          </SectionCard>
        )}

        {/* Education */}
        {formData.education && formData.education.length > 0 && (
          <SectionCard icon={<GraduationCap size={18} />} title="Education">
            <div className="space-y-0">
              {formData.education.map((edu, i) => (
                <TimelineItem
                  key={i}
                  title={`${edu.degree}${edu.field_of_study ? ` in ${edu.field_of_study}` : ""}`}
                  subtitle={edu.institution}
                  meta={
                    edu.start_year
                      ? `${edu.start_year} — ${edu.end_year || "Present"}`
                      : edu.end_year
                        ? `Graduated ${edu.end_year}`
                        : undefined
                  }
                />
              ))}
            </div>
          </SectionCard>
        )}

        {/* Projects */}
        {formData.projects && formData.projects.length > 0 && (
          <SectionCard icon={<FolderOpen size={18} />} title="Projects">
            <div className="space-y-4">
              {formData.projects.map((proj, i) => (
                <div key={i}>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground-secondary">
                      {proj.name}
                      {proj.role && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          ({proj.role})
                        </span>
                      )}
                    </h3>
                    {proj.date && (
                      <span className="text-xs text-subtle-foreground font-medium">
                        {proj.date}
                      </span>
                    )}
                  </div>
                  {proj.url && (
                    <a
                      href={
                        proj.url.startsWith("http")
                          ? proj.url
                          : `https://${proj.url}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-primary hover:underline block mt-0.5"
                    >
                      {proj.url}
                    </a>
                  )}
                  {proj.technologies && proj.technologies.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {proj.technologies.map((tech) => (
                        <span
                          key={tech}
                          className="px-2 py-0.5 text-xs font-medium text-muted-foreground bg-surface-raised rounded"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  )}
                  {(proj.description ||
                    (proj.bullets && proj.bullets.length > 0)) && (
                    <p className="text-sm text-muted-foreground mt-2 leading-relaxed whitespace-pre-line">
                      {proj.description || proj.bullets?.join("\n")}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </SectionCard>
        )}

        {/* Certifications */}
        {formData.certifications && formData.certifications.length > 0 && (
          <SectionCard icon={<Award size={18} />} title="Certifications">
            <div className="space-y-3">
              {formData.certifications.map((cert, i) => (
                <div key={i} className="flex items-start justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground-secondary">
                      {cert.name}
                    </h3>
                    {cert.issuer && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {cert.issuer}
                      </p>
                    )}
                  </div>
                  {cert.year && (
                    <span className="text-xs text-subtle-foreground font-medium shrink-0">
                      {cert.year}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </SectionCard>
        )}

        {/* Languages */}
        {formData.languages && formData.languages.length > 0 && (
          <SectionCard icon={<Languages size={18} />} title="Languages">
            <div className="flex flex-wrap gap-2">
              {formData.languages.map((lang, i) => (
                <span
                  key={i}
                  className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-muted-foreground bg-muted rounded-lg border border-border"
                >
                  {lang}
                </span>
              ))}
            </div>
          </SectionCard>
        )}

        {/* Metadata */}
        <div className="text-xs text-subtle-foreground text-center pb-4 space-x-3">
          {formData.created_at && (
            <span>
              Created {new Date(formData.created_at).toLocaleDateString()}
            </span>
          )}
          {formData.parsed_at && (
            <span>
              · Parsed {new Date(formData.parsed_at).toLocaleDateString()}
            </span>
          )}
          {formData.last_updated && (
            <span>
              · Updated {new Date(formData.last_updated).toLocaleDateString()}
            </span>
          )}
        </div>
      </div>
    );
  }

  // --- Edit Mode ---
  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20">

      {/* Edit Header */}
      <div className="bg-card rounded-xl border border-border shadow-sm p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Pencil size={18} className="text-primary" />
            <h1 className="text-xl font-bold text-foreground">Edit Profile</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCancel}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-muted-foreground bg-card border border-border rounded-lg hover:bg-muted transition-all"
            >
              <X size={14} /> Cancel
            </button>
            <button
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-primary-soft-foreground bg-primary-soft border border-primary-border rounded-lg hover:bg-primary/12 transition-all disabled:opacity-50"
            >
              {isGeneratingPdf ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              {isGeneratingPdf ? "Generating..." : "Download PDF"}
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-primary-foreground bg-primary rounded-lg hover:bg-primary/90 transition-all shadow-sm disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Save size={14} />
              )}
              {isSaving ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      </div>

      <ResumeFormFields
        formData={formData}
        updateField={updateField}
        updateNestedField={updateNestedField}
        updateLinkField={updateLinkField}
        addArrayItem={addArrayItem}
        removeArrayItem={removeArrayItem}
        moveArrayItem={moveArrayItem}
      />

      {/* Bottom action bar — fixed at bottom of viewport */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-card/95 backdrop-blur-sm border-t border-border shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <span className="text-xs text-subtle-foreground">
            Changes are not saved until you click &quot;Save&quot;
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCancel}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-muted-foreground bg-card border border-border rounded-lg hover:bg-muted transition-all"
            >
              <X size={14} /> Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-primary-foreground bg-primary rounded-lg hover:bg-primary/90 transition-all shadow-sm disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Save size={14} />
              )}
              {isSaving ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
