import type {
  CustomSection,
  CustomSectionLayout,
  Links,
  Resume,
  ResumeLinkItem,
  ResumeSectionKey,
  ResumeThemeConfig,
  TailoringFocusTone,
  TailoringPreferences,
} from "@/types";

/**
 * Default body section order (excludes header-level Personal Information & Online Links).
 */
export const DEFAULT_BODY_SECTION_ORDER: ResumeSectionKey[] = [
  "summary",
  "skills",
  "experience",
  "education",
  "projects",
  "certifications",
  "languages",
];

/**
 * Core sections that cannot be removed from any resume.
 */
export const CORE_BODY_SECTION_KEYS = new Set<string>([
  "experience",
  "education",
  "skills",
]);

export const CORE_SECTION_KEYS = new Set<string>([
  "personal",
  "experience",
  "education",
  "skills",
]);

/**
 * Optional predefined sections that can be removed (hidden) and re-added with preserved data.
 */
export const OPTIONAL_PREDEFINED_KEYS = [
  "links",
  "summary",
  "projects",
  "certifications",
  "languages",
] as const;

export type OptionalPredefinedKey = (typeof OPTIONAL_PREDEFINED_KEYS)[number];

export const PREDEFINED_SECTION_LABELS: Record<string, string> = {
  personal: "Personal Information",
  links: "Online Profiles & Links",
  summary: "Professional Summary",
  skills: "Skills",
  experience: "Experience",
  education: "Education",
  projects: "Projects",
  certifications: "Certifications",
  languages: "Languages",
};

export const DEFAULT_PDF_SECTION_TITLES: Record<string, string> = {
  summary: "PROFESSIONAL SUMMARY",
  skills: "SKILLS",
  experience: "PROFESSIONAL EXPERIENCE",
  education: "EDUCATION",
  projects: "PROJECTS",
  certifications: "CERTIFICATIONS",
  languages: "LANGUAGES",
};

export interface CustomSectionTemplate {
  title: string;
  layout: CustomSectionLayout;
  description: string;
}

export const CUSTOM_SECTION_TEMPLATES: CustomSectionTemplate[] = [
  {
    title: "Publications",
    layout: "entries",
    description: "Research papers, articles, journals, and links",
  },
  {
    title: "Awards & Honors",
    layout: "entries",
    description: "Scholarships, fellowships, competition wins, recognitions",
  },
  {
    title: "Volunteering & Leadership",
    layout: "entries",
    description: "Community roles, mentorship, board or non-profit service",
  },
  {
    title: "Patents",
    layout: "entries",
    description: "Filed or granted patents with dates and links",
  },
  {
    title: "Talks & Conferences",
    layout: "entries",
    description: "Keynotes, workshops, panels, and conference presentations",
  },
  {
    title: "Open Source",
    layout: "entries",
    description: "Notable OSS contributions, maintainer roles, repositories",
  },
  {
    title: "Security Clearances & Licenses",
    layout: "tags",
    description: "Compact tag list for clearances, licenses, or domains",
  },
];

export const LINK_PRESETS: { label: string; placeholder: string }[] = [
  { label: "LinkedIn", placeholder: "linkedin.com/in/username" },
  { label: "GitHub", placeholder: "github.com/username" },
  { label: "Portfolio", placeholder: "yoursite.com" },
  { label: "Google Scholar", placeholder: "scholar.google.com/citations?user=..." },
  { label: "Kaggle", placeholder: "kaggle.com/username" },
  { label: "Dribbble", placeholder: "dribbble.com/username" },
  { label: "Medium", placeholder: "medium.com/@username" },
  { label: "X / Twitter", placeholder: "x.com/username" },
  { label: "Hugging Face", placeholder: "huggingface.co/username" },
];

const NA_LINK_VALUES = new Set(["", "NA", "N/A", "NONE", "NULL", "UNDEFINED"]);

function isValidLinkValue(val: unknown): val is string {
  return typeof val === "string" && !NA_LINK_VALUES.has(val.trim().toUpperCase());
}

/**
 * Formats a link URL into an absolute http/https href for clickable links.
 */
export function normalizeLinkHref(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

/**
 * Normalizes either legacy `{ linkedin, github, portfolio }` objects or dynamic
 * `ResumeLinkItem[]` arrays into an ordered list of `{ id, label, url }`.
 * Set `includeEmpty = true` when hydrating form state so blank rows stay editable.
 */
export function normalizeLinksList(
  links: Links | null | undefined,
  includeEmpty: boolean = false
): ResumeLinkItem[] {
  if (!links) return [];

  if (Array.isArray(links)) {
    return links
      .filter((item) => item && typeof item === "object")
      .map((item, idx) => ({
        id:
          typeof item.id === "string" && item.id.trim()
            ? item.id
            : `link_${idx}_${(item.label || "link").toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
        label: typeof item.label === "string" ? item.label : "",
        url: typeof item.url === "string" ? item.url : "",
      }))
      .filter((item) => includeEmpty || isValidLinkValue(item.url));
  }

  const labelMap: Record<string, string> = {
    linkedin: "LinkedIn",
    github: "GitHub",
    portfolio: "Portfolio",
  };

  const result: ResumeLinkItem[] = [];
  for (const [key, value] of Object.entries(links)) {
    if (!isValidLinkValue(value)) continue;
    const label = labelMap[key.toLowerCase()] || key;
    result.push({
      id: `link_${key}`,
      label,
      url: value.trim(),
    });
  }
  return result;
}

/**
 * Converts a CustomSection between layouts (`entries` | `tags` | `text`)
 * non-destructively: populates the target layout from existing content only if
 * the target layout currently has no data, and keeps previous layout fields intact
 * in memory so switching back does not lose work.
 */
export function convertCustomSectionLayout(
  section: CustomSection,
  targetLayout: CustomSectionLayout
): CustomSection {
  if (section.layout === targetLayout) return section;

  const next: CustomSection = { ...section, layout: targetLayout };

  if (targetLayout === "tags") {
    if (!Array.isArray(next.items) || next.items.length === 0) {
      if (section.layout === "text" && section.content?.trim()) {
        next.items = section.content
          .split(/[\n,]/)
          .map((s) => s.trim().replace(/^[\s•*–—\-]+/, "").trim())
          .filter(Boolean);
      } else if (section.layout === "entries" && section.entries?.length) {
        const extracted: string[] = [];
        for (const e of section.entries) {
          if (e.title?.trim()) {
            extracted.push(e.title.trim());
          } else if (e.bullets?.length) {
            extracted.push(...e.bullets.map((b) => b.trim()).filter(Boolean));
          }
        }
        next.items = extracted;
      } else {
        next.items = [];
      }
    }
  } else if (targetLayout === "text") {
    if (!next.content || !next.content.trim()) {
      if (section.layout === "tags" && section.items?.length) {
        next.content = section.items.join(", ");
      } else if (section.layout === "entries" && section.entries?.length) {
        next.content = section.entries
          .map((e) => {
            const head = [e.title, e.subtitle, e.date].filter(Boolean).join(" — ");
            const body =
              e.bullets && e.bullets.length > 0
                ? e.bullets.filter(Boolean).join("\n")
                : e.description || "";
            return [head, body].filter(Boolean).join("\n");
          })
          .filter(Boolean)
          .join("\n\n");
      } else {
        next.content = "";
      }
    }
  } else if (targetLayout === "entries") {
    if (!Array.isArray(next.entries) || next.entries.length === 0) {
      if (section.layout === "tags" && section.items?.length) {
        next.entries = [
          {
            title: section.title || "Item",
            subtitle: "",
            location: "",
            date: "",
            url: "",
            bullets: [...section.items],
            description: section.items.join("\n"),
            context_notes: "",
          },
        ];
      } else if (section.layout === "text" && section.content?.trim()) {
        const lines = section.content
          .split("\n")
          .map((l) => l.trim().replace(/^[\s•*–—\-]+/, "").trim())
          .filter(Boolean);
        next.entries = [
          {
            title: section.title || "Item",
            subtitle: "",
            location: "",
            date: "",
            url: "",
            bullets: lines.length > 0 ? lines : [""],
            description: section.content.trim(),
            context_notes: "",
          },
        ];
      } else {
        next.entries = [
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
      }
    }
  }

  return next;
}

/**
 * Checks whether a section key is a core, non-removable section.
 */
export function isCoreSection(sectionKey: string): boolean {
  return CORE_SECTION_KEYS.has(sectionKey);
}

/**
 * Generates a stable, URL-safe custom section ID.
 */
export function createCustomSectionId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28);
  const rand = Math.random().toString(36).slice(2, 6);
  return `custom_${slug || "section"}_${rand}`;
}

/**
 * Creates a new CustomSection object with sensible empty defaults for the chosen layout.
 */
export function createCustomSection(
  title: string,
  layout: CustomSectionLayout,
  alwaysInclude: boolean = true
): CustomSection {
  const cleanTitle = title.trim() || "Custom Section";
  const base: CustomSection = {
    id: createCustomSectionId(cleanTitle),
    title: cleanTitle,
    layout,
    always_include: alwaysInclude,
  };

  if (layout === "entries") {
    base.entries = [];
  } else if (layout === "tags") {
    base.items = [];
  } else {
    base.content = "";
  }

  return base;
}

export interface ResolvedResumeSections {
  /** Ordered list of body section keys (predefined keys + custom section IDs). */
  sectionOrder: string[];
  /** Hidden/removed optional section keys (never includes core sections). */
  hiddenSections: Set<string>;
  /** Display titles keyed by section key or custom section ID. */
  sectionTitles: Record<string, string>;
  /** Map of custom section ID -> CustomSection. */
  customSectionMap: Map<string, CustomSection>;
}

/**
 * Single source of truth for resolving effective section order, hidden optional sections,
 * and section titles.
 *
 * Priority:
 * 1. Content-level fields (`resume.section_order`, `resume.hidden_sections`, `resume.section_titles`)
 * 2. Legacy style-level fallback (`theme.layout.sectionOrder`, `hiddenSections`, `customSectionTitles`)
 * 3. Built-in defaults (`DEFAULT_BODY_SECTION_ORDER`, `PREDEFINED_SECTION_LABELS`)
 *
 * Defensively guarantees:
 * - Core body sections (`experience`, `education`, `skills`) are never hidden and always in `sectionOrder`.
 * - Every `custom_section` in `resume.custom_sections` appears in `sectionOrder`.
 * - Orphan custom section IDs not present in `resume.custom_sections` are pruned.
 */
export function resolveResumeSectionConfig(
  resume: Partial<Resume> | null | undefined,
  theme?: ResumeThemeConfig | null
): ResolvedResumeSections {
  const customSections = Array.isArray(resume?.custom_sections)
    ? resume.custom_sections
    : [];
  const customSectionMap = new Map<string, CustomSection>();
  for (const cs of customSections) {
    if (cs && typeof cs.id === "string" && cs.id.trim()) {
      customSectionMap.set(cs.id, cs);
    }
  }

  const rawOrder =
    Array.isArray(resume?.section_order) && resume.section_order.length > 0
      ? resume.section_order
      : Array.isArray(theme?.layout?.sectionOrder) &&
        theme.layout.sectionOrder.length > 0
      ? theme.layout.sectionOrder
      : DEFAULT_BODY_SECTION_ORDER;

  const predefinedBodySet = new Set<string>(DEFAULT_BODY_SECTION_ORDER);
  const seen = new Set<string>();
  const sectionOrder: string[] = [];

  for (const key of rawOrder) {
    if (typeof key !== "string" || !key.trim() || seen.has(key)) continue;
    if (predefinedBodySet.has(key) || customSectionMap.has(key)) {
      seen.add(key);
      sectionOrder.push(key);
    }
  }

  // Ensure all predefined body sections exist in sectionOrder (so removed ones stay anchored for restore)
  for (const key of DEFAULT_BODY_SECTION_ORDER) {
    if (!seen.has(key)) {
      seen.add(key);
      sectionOrder.push(key);
    }
  }

  // Append any custom sections missing from sectionOrder
  for (const cs of customSections) {
    if (cs?.id && !seen.has(cs.id)) {
      seen.add(cs.id);
      sectionOrder.push(cs.id);
    }
  }

  const rawHidden = Array.isArray(resume?.hidden_sections)
    ? resume.hidden_sections
    : Array.isArray(theme?.layout?.hiddenSections)
    ? theme.layout.hiddenSections
    : [];

  const hiddenSections = new Set<string>();
  for (const key of rawHidden) {
    if (typeof key === "string" && !isCoreSection(key)) {
      hiddenSections.add(key);
    }
  }

  const sectionTitles: Record<string, string> = {
    ...PREDEFINED_SECTION_LABELS,
  };

  if (theme?.layout?.customSectionTitles) {
    for (const [k, v] of Object.entries(theme.layout.customSectionTitles)) {
      if (typeof v === "string" && v.trim()) {
        sectionTitles[k] = v.trim();
      }
    }
  }

  if (resume?.section_titles) {
    for (const [k, v] of Object.entries(resume.section_titles)) {
      if (typeof v === "string" && v.trim()) {
        sectionTitles[k] = v.trim();
      }
    }
  }

  for (const cs of customSections) {
    if (cs?.id && cs.title?.trim()) {
      sectionTitles[cs.id] = cs.title.trim();
    }
  }

  return {
    sectionOrder,
    hiddenSections,
    sectionTitles,
    customSectionMap,
  };
}

/**
 * Hydrates a Resume object with explicit content-level `section_order`, `hidden_sections`,
 * and `section_titles` when missing (using legacy theme fallback only as initial seed).
 */
export function hydrateResumeSectionFields(
  resume: Resume,
  theme?: ResumeThemeConfig | null
): Resume {
  const resolved = resolveResumeSectionConfig(resume, theme);

  const customTitlesOnly: Record<string, string> = {};
  for (const key of DEFAULT_BODY_SECTION_ORDER) {
    const title = resolved.sectionTitles[key];
    if (title && title !== PREDEFINED_SECTION_LABELS[key]) {
      customTitlesOnly[key] = title;
    }
  }
  if (resume.section_titles) {
    for (const [k, v] of Object.entries(resume.section_titles)) {
      if (typeof v === "string" && v.trim() && v.trim() !== PREDEFINED_SECTION_LABELS[k]) {
        customTitlesOnly[k] = v.trim();
      }
    }
  }

  return {
    ...resume,
    custom_sections: Array.isArray(resume.custom_sections)
      ? resume.custom_sections
      : [],
    section_order:
      Array.isArray(resume.section_order) && resume.section_order.length > 0
        ? resolved.sectionOrder
        : resolved.sectionOrder,
    hidden_sections: Array.isArray(resume.hidden_sections)
      ? resume.hidden_sections.filter((k) => !isCoreSection(k))
      : Array.from(resolved.hiddenSections),
    section_titles:
      resume.section_titles !== undefined
        ? resume.section_titles
        : customTitlesOnly,
  };
}

export const DEFAULT_TAILORING_PREFERENCES: TailoringPreferences = {
  target_length: "2_page",
  focus_tone: "balanced",
  custom_guidance: "",
};

export const TAILORING_TONE_OPTIONS: {
  id: TailoringFocusTone;
  label: string;
  description: string;
}[] = [
  {
    id: "balanced",
    label: "Balanced ATS",
    description: "Clear keyword alignment, outcomes, and balanced breadth",
  },
  {
    id: "impact_metrics",
    label: "Impact & Metrics",
    description: "Front-load measurable KPIs, scale, cost/time savings",
  },
  {
    id: "technical_deep_dive",
    label: "Technical Deep-Dive",
    description: "Spotlight architecture, tooling, systems, and implementation",
  },
  {
    id: "leadership_strategy",
    label: "Leadership & Strategy",
    description: "Emphasize ownership, cross-functional influence, mentoring",
  },
  {
    id: "concise_executive",
    label: "Concise Executive",
    description: "Tight, high-signal bullets stripped of routine operational detail",
  },
];

/**
 * Progressively tightens ATS-safe visual density to help a 2-page spillover fit on 1 page.
 */
export function computeAutoFitThemeForOnePage(theme: ResumeThemeConfig): {
  nextTheme: ResumeThemeConfig;
  changed: boolean;
  summary: string;
} {
  const next: ResumeThemeConfig = JSON.parse(JSON.stringify(theme));
  const changes: string[] = [];

  if (next.typography.lineSpacing === "relaxed") {
    next.typography.lineSpacing = "normal";
    changes.push("line spacing -> normal");
  } else if (next.typography.lineSpacing === "normal") {
    next.typography.lineSpacing = "tight";
    changes.push("line spacing -> tight");
  }

  if (next.layout.margins === "wide") {
    next.layout.margins = "normal";
    changes.push("margins -> normal");
  } else if (next.layout.margins === "normal") {
    next.layout.margins = "compact";
    changes.push("margins -> compact");
  }

  if (next.typography.fontSizeScale === "spacious") {
    next.typography.fontSizeScale = "normal";
    changes.push("font size -> normal");
  } else if (next.typography.fontSizeScale === "normal") {
    next.typography.fontSizeScale = "compact";
    changes.push("font size -> compact");
  }

  if (next.layout.skillsLayout === "grid_3col" && changes.length < 2) {
    next.layout.skillsLayout = "inline_wrap";
    changes.push("skills -> inline wrap");
  }

  if (changes.length === 0) {
    return {
      nextTheme: theme,
      changed: false,
      summary: "Theme is already at minimum compact spacing.",
    };
  }

  next.preset = "custom";
  return {
    nextTheme: next,
    changed: true,
    summary: `Adjusted ${changes.join(", ")}.`,
  };
}
