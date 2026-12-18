"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, Link2, Mail, MapPin, Phone } from "lucide-react";
import type { CustomSection, Resume } from "@/types";
import { PREDEFINED_SECTION_LABELS, normalizeLinksList, resolveResumeSectionConfig } from "@/lib/resume-sections";

interface ResumeOutlineProps {
  resume: Resume;
}

interface OutlineItem {
  title: string;
  meta: string;
  bullets: string[];
  text?: string;
}

interface OutlineSection {
  key: string;
  title: string;
  countLabel: string;
  isOther: boolean;
  items?: OutlineItem[];
  chips?: string[];
  text?: string;
}

const join = (...parts: (string | null | undefined)[]) => parts.map((p) => (p || "").trim()).filter(Boolean).join(" · ");
const dates = (a?: string | null, b?: string | null) => [a, b].map((d) => (d || "").trim()).filter(Boolean).join(" – ");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function bulletsOf(item: { bullets?: string[] | null; description?: string | null }): string[] {
  if (item.bullets && item.bullets.length > 0) return item.bullets;
  return (item.description || "")
    .split("\n")
    .map((b) => b.trim())
    .filter(Boolean);
}

function customToOutline(cs: CustomSection): Omit<OutlineSection, "key" | "title" | "isOther"> {
  if (cs.layout === "tags") return { countLabel: plural(cs.items?.length || 0, "item"), chips: cs.items || [] };
  if (cs.layout === "text") {
    const lines = (cs.content || "").split("\n").filter((l) => l.trim());
    return { countLabel: plural(lines.length, "line"), text: cs.content || "" };
  }
  const entries = cs.entries || [];
  return {
    countLabel: plural(entries.length, "item"),
    items: entries.map((e) => ({
      title: e.title || "Untitled",
      meta: join(e.subtitle, e.location, e.date),
      bullets: bulletsOf(e),
    })),
  };
}

/** Everything read from the resume, section by section, for a quick "does this look right" check. */
export function ResumeOutline({ resume }: ResumeOutlineProps) {
  const sections = useMemo<OutlineSection[]>(() => {
    const { sectionOrder, sectionTitles, customSectionMap } = resolveResumeSectionConfig(resume);
    const out: OutlineSection[] = [];
    for (const key of sectionOrder) {
      const title = sectionTitles[key] || PREDEFINED_SECTION_LABELS[key] || key;
      const custom = customSectionMap.get(key);
      if (custom) {
        out.push({ key, title: custom.title, isOther: custom.title === "Other", ...customToOutline(custom) });
        continue;
      }
      switch (key) {
        case "summary":
          if (resume.summary) out.push({ key, title, isOther: false, countLabel: "", text: resume.summary });
          break;
        case "skills":
          if (resume.skills?.length)
            out.push({ key, title, isOther: false, countLabel: plural(resume.skills.length, "skill"), chips: resume.skills });
          break;
        case "languages":
          if (resume.languages?.length)
            out.push({ key, title, isOther: false, countLabel: plural(resume.languages.length, "language"), chips: resume.languages });
          break;
        case "experience":
          if (resume.experience?.length)
            out.push({
              key,
              title,
              isOther: false,
              countLabel: plural(resume.experience.length, "role"),
              items: resume.experience.map((e) => ({
                title: e.job_title || "Untitled role",
                meta: join(e.company, e.location, dates(e.start_date, e.end_date)),
                bullets: bulletsOf(e),
              })),
            });
          break;
        case "projects":
          if (resume.projects?.length)
            out.push({
              key,
              title,
              isOther: false,
              countLabel: plural(resume.projects.length, "project"),
              items: resume.projects.map((p) => ({ title: p.name || "Untitled project", meta: join(p.role, p.date, p.url), bullets: bulletsOf(p) })),
            });
          break;
        case "education":
          if (resume.education?.length)
            out.push({
              key,
              title,
              isOther: false,
              countLabel: plural(resume.education.length, "entry", "entries"),
              items: resume.education.map((e) => ({
                title: join(e.degree, e.field_of_study) || "Untitled",
                meta: join(e.institution, dates(e.start_year, e.end_year)),
                bullets: [],
              })),
            });
          break;
        case "certifications":
          if (resume.certifications?.length)
            out.push({
              key,
              title,
              isOther: false,
              countLabel: plural(resume.certifications.length, "certificate"),
              items: resume.certifications.map((c) => ({ title: c.name, meta: join(c.issuer, c.year), bullets: [] })),
            });
          break;
      }
    }
    return out;
  }, [resume]);

  const [open, setOpen] = useState<Set<string>>(() => new Set(sections.filter((s) => s.isOther).map((s) => s.key)));
  const allOpen = sections.length > 0 && sections.every((s) => open.has(s.key));
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const links = normalizeLinksList(resume.links);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-foreground">Here&apos;s everything we read</p>
        <button
          type="button"
          onClick={() => setOpen(allOpen ? new Set() : new Set(sections.map((s) => s.key)))}
          className="text-xs font-semibold text-primary hover:text-primary-soft-foreground"
        >
          {allOpen ? "Collapse all" : "Expand all"}
        </button>
      </div>

      {/* Contact (shown here only; never sent to the AI) */}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 rounded-2xl border border-border/70 bg-card px-4 py-3 text-xs text-foreground-secondary shadow-xs">
        {resume.email && (
          <span className="inline-flex items-center gap-1.5">
            <Mail className="size-3.5 text-muted-foreground" /> {resume.email}
          </span>
        )}
        {resume.phone && (
          <span className="inline-flex items-center gap-1.5">
            <Phone className="size-3.5 text-muted-foreground" /> {resume.phone}
          </span>
        )}
        {resume.location && (
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-3.5 text-muted-foreground" /> {resume.location}
          </span>
        )}
        {links.map((l) => (
          <span key={l.id} className="inline-flex items-center gap-1.5">
            <Link2 className="size-3.5 text-muted-foreground" /> {l.label || l.url}
          </span>
        ))}
        {!resume.email && !resume.phone && !resume.location && links.length === 0 && (
          <span className="text-muted-foreground">No contact details found.</span>
        )}
      </div>

      {sections.map((section) => {
        const isOpen = open.has(section.key);
        return (
          <section
            key={section.key}
            className={`overflow-hidden rounded-2xl border shadow-xs ${
              section.isOther ? "border-warning-border bg-warning-soft/40" : "border-border/70 bg-card"
            }`}
          >
            <button
              type="button"
              onClick={() => toggle(section.key)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40"
            >
              <span className="flex min-w-0 items-center gap-2">
                {section.isOther && <AlertTriangle className="size-4 shrink-0 text-warning" />}
                <span className="truncate text-sm font-semibold text-foreground">{section.title}</span>
                {section.countLabel && <span className="shrink-0 text-xs text-muted-foreground">{section.countLabel}</span>}
              </span>
              <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`} />
            </button>

            {isOpen && (
              <div className="space-y-3 border-t border-border/60 px-4 py-3 animate-card-enter">
                {section.isOther && (
                  <p className="text-xs text-warning-soft-foreground">
                    We couldn&apos;t tell where these lines belong. Nothing was dropped; move them in Resume Studio later.
                  </p>
                )}
                {section.text && (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-foreground-secondary">{section.text}</p>
                )}
                {section.chips && (
                  <div className="flex flex-wrap gap-1.5">
                    {section.chips.map((c) => (
                      <span key={c} className="rounded-full border border-border bg-muted/60 px-2.5 py-1 text-xs text-foreground-secondary">
                        {c}
                      </span>
                    ))}
                  </div>
                )}
                {section.items?.map((item, idx) => (
                  <div key={idx} className={idx > 0 ? "border-t border-border/50 pt-3" : ""}>
                    <p className="text-sm font-semibold text-foreground">{item.title}</p>
                    {item.meta && <p className="text-xs text-muted-foreground">{item.meta}</p>}
                    {item.bullets.length > 0 && (
                      <ul className="mt-1.5 space-y-1">
                        {item.bullets.map((b, i) => (
                          <li key={i} className="flex gap-2 text-sm leading-relaxed text-foreground-secondary">
                            <span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
