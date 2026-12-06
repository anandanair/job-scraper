import PDFDocument from "pdfkit";
import { CustomSection, Links, Resume, ResumeThemeConfig } from "@/types";
import { DEFAULT_THEME_CONFIG } from "@/lib/resume-presets";
import {
  DEFAULT_PDF_SECTION_TITLES,
  PREDEFINED_SECTION_LABELS,
  normalizeLinkHref,
  normalizeLinksList,
  resolveResumeSectionConfig,
} from "@/lib/resume-sections";

// The API receives a resume data object without technical metadata fields
export type ResumeInput = Omit<
  Resume,
  "id" | "created_at" | "parsed_at" | "last_updated" | "resume_link" | "theme_config"
>;

// Letter size in points: 8.5" x 11"
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;

// --- Abbreviation-safe sentence splitter ---
const ABBREVIATIONS: Record<string, string> = {
  "e.g.": "TEMP_EG",
  "i.e.": "TEMP_IE",
  "etc.": "TEMP_ETC",
  "vs.": "TEMP_VS",
  "Mr.": "TEMP_MR",
  "Mrs.": "TEMP_MRS",
  "Ms.": "TEMP_MS",
  "Dr.": "TEMP_DR",
  "St.": "TEMP_ST",
  "Ph.D.": "TEMP_PHD",
  "U.S.": "TEMP_US",
  "U.K.": "TEMP_UK",
};

function protectAbbreviations(text: string): string {
  let result = text;
  for (const [abbr, placeholder] of Object.entries(ABBREVIATIONS)) {
    result = result.replaceAll(abbr, placeholder);
  }
  return result;
}

function restoreAbbreviations(text: string): string {
  let result = text;
  for (const [abbr, placeholder] of Object.entries(ABBREVIATIONS)) {
    result = result.replaceAll(placeholder, abbr);
  }
  return result;
}

function splitIntoSentences(text: string): string[] {
  const protectedText = protectAbbreviations(text.trim());
  const rawSentences = protectedText.split(". ");

  const sentences: string[] = [];
  for (let i = 0; i < rawSentences.length; i++) {
    let sentence = rawSentences[i];
    if (!sentence) continue;
    sentence = restoreAbbreviations(sentence);

    if (
      i < rawSentences.length - 1 ||
      ![".", "!", "?"].includes(sentence[sentence.length - 1])
    ) {
      sentence = sentence + ".";
    }

    sentences.push(sentence.trim());
  }
  return sentences;
}

function isNA(value: string | null | undefined): boolean {
  if (!value) return true;
  const upper = value.trim().toUpperCase();
  return upper === "" || upper === "NA" || upper === "N/A" || upper === "NONE" || upper === "NULL" || upper === "UNDEFINED";
}

// --- Font family helper ---
function getFontFamilyNames(font: string) {
  if (font === "Times-Roman") {
    return {
      regular: "Times-Roman",
      bold: "Times-Bold",
      italic: "Times-Italic",
      boldItalic: "Times-BoldItalic",
    };
  }
  if (font === "Courier") {
    return {
      regular: "Courier",
      bold: "Courier-Bold",
      italic: "Courier-Oblique",
      boldItalic: "Courier-BoldOblique",
    };
  }
  // Default: Helvetica
  return {
    regular: "Helvetica",
    bold: "Helvetica-Bold",
    italic: "Helvetica-Oblique",
    boldItalic: "Helvetica-BoldOblique",
  };
}

// --- Font sizing scale helper ---
function getFontSizes(scale: string) {
  if (scale === "compact") {
    return {
      name: 22,
      heading: 10.5,
      jobTitle: 10.5,
      body: 9,
      contact: 8.5,
      meta: 8,
    };
  }
  if (scale === "spacious") {
    return {
      name: 26,
      heading: 12.5,
      jobTitle: 12,
      body: 10,
      contact: 9.5,
      meta: 9,
    };
  }
  // Normal
  return {
    name: 24,
    heading: 11.5,
    jobTitle: 11.5,
    body: 9.5,
    contact: 9,
    meta: 8.5,
  };
}

// --- Margin helper ---
function getMargins(margins: string) {
  if (margins === "compact") {
    return {
      top: 25.2, // ~0.35 in
      bottom: 25.2,
      left: 28.8, // ~0.4 in
      right: 28.8,
    };
  }
  if (margins === "wide") {
    return {
      top: 43.2, // 0.6 in
      bottom: 43.2,
      left: 43.2,
      right: 43.2,
    };
  }
  // Normal default
  return {
    top: 32.4, // 0.45 in
    bottom: 32.4,
    left: 36.0, // 0.5 in
    right: 36.0,
  };
}

// --- Helper: Check if we need a new page ---
function ensureSpace(
  doc: PDFKit.PDFDocument,
  neededHeight: number,
  marginBottom: number
) {
  if (doc.y + neededHeight > PAGE_HEIGHT - marginBottom) {
    doc.addPage();
  }
}

// --- Section heading with optional horizontal rule and orphan lookahead ---
function drawSectionHeading(
  doc: PDFKit.PDFDocument,
  title: string,
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number,
  lookaheadHeight: number = 70
) {
  ensureSpace(doc, lookaheadHeight, margins.bottom);
  if (doc.y > margins.top + 5) {
    doc.moveDown(0.4);
  }

  const headingStyle = theme.layout.headingStyle || "underline";

  if (headingStyle === "left_bar") {
    const barY = doc.y;
    const barHeight = sizes.heading + 2;
    doc
      .rect(margins.left, barY + 1, 3.5, barHeight)
      .fillColor(theme.colors.primary)
      .fill();

    doc
      .font(fonts.bold)
      .fontSize(sizes.heading)
      .fillColor(theme.colors.primary)
      .text(title, margins.left + 8, barY, { width: contentWidth - 8 });
    doc.y = barY + barHeight + 4;
  } else if (headingStyle === "shaded_pill") {
    const pillY = doc.y;
    const pillHeight = sizes.heading + 6;
    doc
      .rect(margins.left, pillY - 1, contentWidth, pillHeight)
      .fillColor(theme.colors.primary)
      .fillOpacity(0.12)
      .fill()
      .fillOpacity(1);

    doc
      .font(fonts.bold)
      .fontSize(sizes.heading)
      .fillColor(theme.colors.primary)
      .text(title, margins.left + 6, pillY + 2, { width: contentWidth - 12 });
    doc.y = pillY + pillHeight + 5;
  } else if (headingStyle === "borderless") {
    doc
      .font(fonts.bold)
      .fontSize(sizes.heading)
      .fillColor(theme.colors.primary)
      .text(title, margins.left, doc.y, { width: contentWidth });
    doc.y += 5;
  } else {
    // Default: "underline"
    doc
      .font(fonts.bold)
      .fontSize(sizes.heading)
      .fillColor(theme.colors.primary)
      .text(title, margins.left, doc.y, { width: contentWidth });

    if (theme.layout.showDividers !== false) {
      const ruleY = doc.y + 2;
      doc
        .moveTo(margins.left, ruleY)
        .lineTo(PAGE_WIDTH - margins.right, ruleY)
        .strokeColor(theme.colors.divider)
        .lineWidth(theme.layout.dividerThickness || 1)
        .stroke();
      doc.y = ruleY + 6;
    } else {
      doc.y += 4;
    }
  }
}


/**
 * Strips leading bullet symbols, asterisks, dashes, and extra whitespace
 * so bullets never render double markers like "• - " or "• • "
 */
export function cleanBulletText(text: string): string {
  if (!text) return "";
  return text.trim().replace(/^[\s•*–—◦▪‣⁃+\-]+/g, "").trim();
}

// --- Helper: extract bullet lines safely from description ---
function getBulletLines(description: string): string[] {
  if (description.includes("\n")) {
    return description
      .split("\n")
      .map(cleanBulletText)
      .filter(Boolean);
  }
  return splitIntoSentences(description).map(cleanBulletText).filter(Boolean);
}

// --- Bullet point text ---
function drawBullet(
  doc: PDFKit.PDFDocument,
  text: string,
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number
) {
  const lineGap =
    theme.typography.lineSpacing === "tight"
      ? 1
      : theme.typography.lineSpacing === "relaxed"
      ? 3
      : 2;

  doc.font(fonts.regular).fontSize(sizes.body);
  const bulletHeight = doc.heightOfString(`• ${text}`, {
    width: contentWidth - 12,
    lineGap,
  });

  // Ensure individual bullet doesn't split awkwardly across page bottom
  ensureSpace(doc, bulletHeight + 2, margins.bottom);

  doc
    .font(fonts.regular)
    .fontSize(sizes.body)
    .fillColor(theme.colors.text)
    .text(`• ${text}`, margins.left + 12, doc.y, {
      width: contentWidth - 12,
      lineGap,
    });
  doc.y += 2;
}

// --- Description handler: bullets from newlines or sentence splitting ---
function drawDescription(
  doc: PDFKit.PDFDocument,
  description: string,
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number
) {
  const bullets = getBulletLines(description);
  for (const bulletText of bullets) {
    drawBullet(doc, bulletText, theme, fonts, sizes, margins, contentWidth);
  }
}

// --- Bullet list handler: direct array of bullets ---
function drawBulletList(
  doc: PDFKit.PDFDocument,
  bullets: string[],
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number
) {
  for (const bulletText of bullets) {
    if (!isNA(bulletText)) {
      drawBullet(doc, bulletText, theme, fonts, sizes, margins, contentWidth);
    }
  }
}

// --- Two-column row (left text + right-aligned text) ---
function drawTwoColumnRow(
  doc: PDFKit.PDFDocument,
  leftText: string,
  leftFont: string,
  leftSize: number,
  leftColor: string,
  rightText: string,
  rightFont: string,
  rightSize: number,
  rightColor: string,
  leftWidth: number,
  rightWidth: number,
  margins: ReturnType<typeof getMargins>,
  neededHeight: number = 20
) {
  ensureSpace(doc, neededHeight, margins.bottom);
  const startY = doc.y;

  // Draw left text
  doc.font(leftFont).fontSize(leftSize).fillColor(leftColor);
  const cleanLeftText = leftText.replace(/<\/?b>/g, "");
  doc.text(cleanLeftText, margins.left, startY, {
    width: leftWidth,
    continued: false,
  });
  const leftEndY = doc.y;

  // Draw right text (right-aligned)
  doc.font(rightFont).fontSize(rightSize).fillColor(rightColor);
  doc.text(rightText, margins.left + leftWidth, startY, {
    width: rightWidth,
    align: "right",
  });
  const rightEndY = doc.y;

  doc.y = Math.max(leftEndY, rightEndY);
}

// ==========================================
// SECTION RENDERERS
// ==========================================

function renderSummary(
  doc: PDFKit.PDFDocument,
  resumeData: ResumeInput,
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number,
  title: string = "PROFESSIONAL SUMMARY"
) {
  if (!resumeData.summary || isNA(resumeData.summary)) return;

  drawSectionHeading(
    doc,
    title,
    theme,
    fonts,
    sizes,
    margins,
    contentWidth,
    60
  );

  let cleanedSummary = resumeData.summary.replace(/<\/?b>/g, "");
  if (cleanedSummary.startsWith('"') && cleanedSummary.endsWith('"')) {
    cleanedSummary = cleanedSummary.slice(1, -1);
  }

  const lineGap =
    theme.typography.lineSpacing === "tight"
      ? 1
      : theme.typography.lineSpacing === "relaxed"
      ? 3
      : 2;

  ensureSpace(doc, 30, margins.bottom);
  doc
    .font(fonts.regular)
    .fontSize(sizes.body)
    .fillColor(theme.colors.text)
    .text(cleanedSummary, margins.left, doc.y, {
      width: contentWidth,
      lineGap,
    });
  doc.y += 4;
}

function renderTagItems(
  doc: PDFKit.PDFDocument,
  items: string[],
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number,
  title: string
) {
  const cleanItems = items.filter((s) => !isNA(s));
  if (cleanItems.length === 0) return;

  drawSectionHeading(
    doc,
    title,
    theme,
    fonts,
    sizes,
    margins,
    contentWidth,
    65
  );

  if (theme.layout.skillsLayout === "inline_wrap") {
    ensureSpace(doc, 22, margins.bottom);
    doc
      .font(fonts.regular)
      .fontSize(sizes.body)
      .fillColor(theme.colors.text)
      .text(cleanItems.join("  •  "), margins.left, doc.y, {
        width: contentWidth,
        lineGap: 3,
      });
    doc.y += 6;
  } else {
    const numColumns = 3;
    const colWidth = contentWidth / numColumns;
    const rows = Math.ceil(cleanItems.length / numColumns);

    for (let i = 0; i < rows; i++) {
      ensureSpace(doc, 16, margins.bottom);
      const rowY = doc.y;
      let maxHeight = 0;

      for (let j = 0; j < numColumns; j++) {
        const itemIndex = i * numColumns + j;
        if (itemIndex < cleanItems.length) {
          const itemText = `• ${cleanItems[itemIndex]}`;
          const colPad = j === 0 ? 0 : 8;
          const colX = margins.left + j * colWidth + colPad;
          const adjustedWidth = colWidth - colPad - 4;

          doc
            .font(fonts.regular)
            .fontSize(sizes.body)
            .fillColor(theme.colors.text)
            .text(itemText, colX, rowY, {
              width: adjustedWidth,
              lineGap: 2,
            });

          const cellHeight = doc.y - rowY;
          if (cellHeight > maxHeight) maxHeight = cellHeight;
        }
      }
      doc.y = rowY + maxHeight + 3;
    }
    doc.y += 5;
  }
}

function renderSkills(
  doc: PDFKit.PDFDocument,
  resumeData: ResumeInput,
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number,
  title: string = "SKILLS"
) {
  if (!resumeData.skills || resumeData.skills.length === 0) return;
  renderTagItems(
    doc,
    resumeData.skills,
    theme,
    fonts,
    sizes,
    margins,
    contentWidth,
    title
  );
}

function renderExperience(
  doc: PDFKit.PDFDocument,
  resumeData: ResumeInput,
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number,
  title: string = "PROFESSIONAL EXPERIENCE"
) {
  const visibleExperiences = (resumeData.experience || []).filter(
    (exp) => !exp?.hidden
  );
  if (visibleExperiences.length === 0) return;

  // Orphan prevention: section heading + first entry (title, company, 1-2 bullets) must fit together
  drawSectionHeading(
    doc,
    title,
    theme,
    fonts,
    sizes,
    margins,
    contentWidth,
    95
  );

  const lineGap =
    theme.typography.lineSpacing === "tight"
      ? 1
      : theme.typography.lineSpacing === "relaxed"
      ? 3
      : 2;

  for (const exp of visibleExperiences) {
    const jobTitle = isNA(exp.job_title) ? "" : exp.job_title;
    const companyParts: string[] = [];
    if (!isNA(exp.company)) companyParts.push(exp.company!);
    if (!isNA(exp.location)) companyParts.push(exp.location!);
    const companyLocation = companyParts.join(" | ");

    let dates = "";
    if (!isNA(exp.start_date) && !isNA(exp.end_date)) {
      dates = `${exp.start_date} - ${exp.end_date}`;
    } else if (!isNA(exp.start_date)) {
      dates = `${exp.start_date} - Present`;
    }

    const rightWidth = 2.0 * 72;
    const leftWidth = contentWidth - rightWidth;

    // Calculate minimum keep-together height for this job entry:
    // Header (Job Title + Dates + Company) + at least the first bullet point
    const rawBullets =
      exp.bullets && exp.bullets.length > 0
        ? exp.bullets.filter((b) => !isNA(b))
        : !isNA(exp.description)
        ? getBulletLines(exp.description!)
        : [];
    const bullets = rawBullets.map(cleanBulletText).filter(Boolean);

    doc.font(fonts.regular).fontSize(sizes.body);
    const firstBulletH =
      bullets.length > 0
        ? doc.heightOfString(`• ${bullets[0]}`, {
            width: contentWidth - 12,
            lineGap,
          }) + 4
        : 18;

    const hasRoleTech =
      exp.technologies &&
      exp.technologies.length > 0 &&
      !(exp.technologies.length === 1 && exp.technologies[0] === "NA");

    doc.font(fonts.bold).fontSize(sizes.jobTitle);
    const jobTitleH = doc.heightOfString(jobTitle, { width: leftWidth, lineGap });

    doc.font(fonts.bold).fontSize(sizes.body);
    const companyH = companyLocation
      ? doc.heightOfString(companyLocation, { width: contentWidth, lineGap }) + 4
      : 0;

    const roleTechH = hasRoleTech
      ? doc.heightOfString(`Technologies: ${exp.technologies!.join(", ")}`, { width: contentWidth, lineGap }) + 4
      : 0;

    const entryHeaderHeight =
      jobTitleH +
      2 +
      companyH +
      roleTechH +
      firstBulletH +
      4;

    ensureSpace(doc, entryHeaderHeight, margins.bottom);

    drawTwoColumnRow(
      doc,
      jobTitle,
      fonts.bold,
      sizes.jobTitle,
      theme.colors.primary,
      dates,
      fonts.italic,
      sizes.meta,
      theme.colors.light,
      leftWidth,
      rightWidth,
      margins,
      sizes.jobTitle + 2
    );

    // Company | Location
    if (companyLocation) {
      doc
        .font(fonts.bold)
        .fontSize(sizes.body)
        .fillColor(theme.colors.secondary)
        .text(companyLocation, margins.left, doc.y, { width: contentWidth });
      doc.y += 3;
    }

    // Role Technologies (if present)
    if (hasRoleTech && exp.technologies) {
      const techList = exp.technologies.filter((t) => !isNA(t));
      if (techList.length > 0) {
        doc
          .font(fonts.italic)
          .fontSize(sizes.meta)
          .fillColor(theme.colors.light);
        doc.text(`Technologies: ${techList.join(", ")}`, margins.left, doc.y, {
          width: contentWidth,
        });
        doc.y += 3;
      }
    }

    // Description bullets (will naturally split across pages if there are many bullets)
    // Note: context_notes are strictly excluded from the rendered PDF
    if (bullets.length > 0) {
      drawBulletList(
        doc,
        bullets,
        theme,
        fonts,
        sizes,
        margins,
        contentWidth
      );
    }

    doc.y += 8;
  }
}

function renderEducation(
  doc: PDFKit.PDFDocument,
  resumeData: ResumeInput,
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number,
  title: string = "EDUCATION"
) {
  const visibleEducation = (resumeData.education || []).filter(
    (edu) => !edu?.hidden
  );
  if (visibleEducation.length === 0) return;

  drawSectionHeading(
    doc,
    title,
    theme,
    fonts,
    sizes,
    margins,
    contentWidth,
    70
  );

  for (const edu of visibleEducation) {
    let degreeInfo = isNA(edu.degree) ? "" : edu.degree;
    if (!isNA(edu.field_of_study)) {
      degreeInfo += `, ${edu.field_of_study}`;
    }

    let years = "";
    if (!isNA(edu.start_year) && !isNA(edu.end_year)) {
      years = `${edu.start_year} - ${edu.end_year}`;
    } else if (!isNA(edu.start_year)) {
      years = `Started ${edu.start_year}`;
    } else if (!isNA(edu.end_year)) {
      years = `Graduated ${edu.end_year}`;
    }

    const rightWidth = 1.8 * 72;
    const leftWidth = contentWidth - rightWidth;

    // Keep entire education item together (Degree + Institution + Years)
    ensureSpace(doc, 45, margins.bottom);

    drawTwoColumnRow(
      doc,
      degreeInfo,
      fonts.bold,
      sizes.body,
      theme.colors.text,
      years,
      fonts.italic,
      sizes.meta,
      theme.colors.light,
      leftWidth,
      rightWidth,
      margins,
      sizes.body + 2
    );

    if (!isNA(edu.institution)) {
      doc
        .font(fonts.regular)
        .fontSize(sizes.body)
        .fillColor(theme.colors.secondary)
        .text(edu.institution!, margins.left, doc.y, { width: contentWidth });
    }

    doc.y += 8;
  }
}

function renderProjects(
  doc: PDFKit.PDFDocument,
  resumeData: ResumeInput,
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number,
  title: string = "PROJECTS"
) {
  const visibleProjects = (resumeData.projects || []).filter(
    (proj) => !proj?.hidden && !isNA(proj?.name)
  );
  if (visibleProjects.length === 0) return;

  drawSectionHeading(
    doc,
    title,
    theme,
    fonts,
    sizes,
    margins,
    contentWidth,
    75
  );

  for (const proj of visibleProjects) {

    const rawProjBullets =
      proj.bullets && proj.bullets.length > 0
        ? proj.bullets.filter((b) => !isNA(b))
        : !isNA(proj.description)
        ? getBulletLines(proj.description!)
        : [];
    const projBullets = rawProjBullets.map(cleanBulletText).filter(Boolean);
    doc.font(fonts.regular).fontSize(sizes.body);
    const lineGap =
      theme.typography.lineSpacing === "tight"
        ? 1
        : theme.typography.lineSpacing === "relaxed"
        ? 3
        : 2;
    const firstBulletH =
      projBullets.length > 0
        ? doc.heightOfString(`• ${projBullets[0]}`, {
            width: contentWidth - 12,
            lineGap,
          }) + 4
        : 18;

    const hasTech =
      proj.technologies &&
      proj.technologies.length > 0 &&
      !(proj.technologies.length === 1 && proj.technologies[0] === "NA");

    const rightWidth = 2.0 * 72;
    const leftWidth = contentWidth - rightWidth;
    const dateText = !isNA(proj.date) ? proj.date! : "";

    doc.font(fonts.bold).fontSize(sizes.jobTitle);
    const projNameH = doc.heightOfString(proj.name, { width: leftWidth, lineGap });

    doc.font(fonts.italic).fontSize(sizes.body);
    const roleH = !isNA(proj.role)
      ? doc.heightOfString(proj.role!, { width: contentWidth, lineGap }) + 3
      : 0;

    doc.font(fonts.regular).fontSize(sizes.meta);
    const urlH = !isNA(proj.url)
      ? doc.heightOfString(proj.url!, { width: contentWidth, lineGap }) + 3
      : 0;

    const techH = hasTech
      ? doc.heightOfString(`Technologies: ${proj.technologies!.join(", ")}`, { width: contentWidth, lineGap }) + 3
      : 0;

    const projHeaderHeight =
      projNameH +
      2 +
      roleH +
      urlH +
      techH +
      firstBulletH +
      4;

    // Keep project title + metadata + first bullet together
    ensureSpace(doc, projHeaderHeight, margins.bottom);

    if (dateText) {
      drawTwoColumnRow(
        doc,
        proj.name,
        fonts.bold,
        sizes.jobTitle,
        theme.colors.primary,
        dateText,
        fonts.italic,
        sizes.meta,
        theme.colors.light,
        leftWidth,
        rightWidth,
        margins,
        sizes.jobTitle + 2
      );
    } else {
      doc
        .font(fonts.bold)
        .fontSize(sizes.jobTitle)
        .fillColor(theme.colors.primary)
        .text(proj.name, margins.left, doc.y, { width: contentWidth });
      doc.y += 2;
    }

    // Role / Subtitle
    if (!isNA(proj.role)) {
      doc
        .font(fonts.italic)
        .fontSize(sizes.body)
        .fillColor(theme.colors.secondary)
        .text(proj.role!, margins.left, doc.y, { width: contentWidth });
      doc.y += 2;
    }

    // Clickable Project Link
    if (!isNA(proj.url)) {
      doc
        .font(fonts.regular)
        .fontSize(sizes.meta)
        .fillColor(theme.colors.primary)
        .text(proj.url!, margins.left, doc.y, {
          link: proj.url!,
          underline: true,
          width: contentWidth,
        });
      doc.y += 2;
    }

    // Technologies
    if (hasTech && proj.technologies) {
      const techList = proj.technologies.filter((t) => !isNA(t));
      if (techList.length > 0) {
        doc
          .font(fonts.italic)
          .fontSize(sizes.meta)
          .fillColor(theme.colors.light);
        doc.text(`Technologies: ${techList.join(", ")}`, margins.left, doc.y, {
          width: contentWidth,
        });
        doc.y += 3;
      }
    }

    // Bullet points (context_notes are strictly excluded from the rendered PDF)
    if (projBullets.length > 0) {
      drawBulletList(
        doc,
        projBullets,
        theme,
        fonts,
        sizes,
        margins,
        contentWidth
      );
    }

    doc.y += 8;
  }
}

function renderCertifications(
  doc: PDFKit.PDFDocument,
  resumeData: ResumeInput,
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number,
  title: string = "CERTIFICATIONS"
) {
  const visibleCertifications = (resumeData.certifications || []).filter(
    (cert) => !cert?.hidden && (!isNA(cert?.name) || !isNA(cert?.issuer))
  );
  if (visibleCertifications.length === 0) return;

  drawSectionHeading(
    doc,
    title,
    theme,
    fonts,
    sizes,
    margins,
    contentWidth,
    65
  );

  for (const cert of visibleCertifications) {

    const certName = isNA(cert.name) ? "" : cert.name;
    const yearText = isNA(cert.year) ? "" : cert.year!;

    const rightWidth = 1.8 * 72;
    const leftWidth = contentWidth - rightWidth;

    // Keep entire certification entry together
    ensureSpace(doc, 42, margins.bottom);

    drawTwoColumnRow(
      doc,
      certName,
      fonts.bold,
      sizes.body,
      theme.colors.text,
      yearText,
      fonts.italic,
      sizes.meta,
      theme.colors.light,
      leftWidth,
      rightWidth,
      margins,
      sizes.body + 2
    );

    if (!isNA(cert.issuer)) {
      doc
        .font(fonts.regular)
        .fontSize(sizes.body)
        .fillColor(theme.colors.secondary)
        .text(cert.issuer!, margins.left, doc.y, { width: contentWidth });
    }

    doc.y += 6;
  }
}

function renderLanguages(
  doc: PDFKit.PDFDocument,
  resumeData: ResumeInput,
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number,
  title: string = "LANGUAGES"
) {
  if (!resumeData.languages || resumeData.languages.length === 0) return;
  const langList = resumeData.languages.filter((l) => !isNA(l));
  if (langList.length === 0) return;

  drawSectionHeading(
    doc,
    title,
    theme,
    fonts,
    sizes,
    margins,
    contentWidth,
    55
  );

  ensureSpace(doc, 25, margins.bottom);
  doc
    .font(fonts.regular)
    .fontSize(sizes.body)
    .fillColor(theme.colors.text)
    .text(langList.join(", "), margins.left, doc.y, {
      width: contentWidth,
    });
  doc.y += 6;
}

function renderCustomSection(
  doc: PDFKit.PDFDocument,
  section: CustomSection,
  theme: ResumeThemeConfig,
  fonts: ReturnType<typeof getFontFamilyNames>,
  sizes: ReturnType<typeof getFontSizes>,
  margins: ReturnType<typeof getMargins>,
  contentWidth: number,
  title: string
) {
  const lineGap =
    theme.typography.lineSpacing === "tight"
      ? 1
      : theme.typography.lineSpacing === "relaxed"
      ? 3
      : 2;

  if (section.layout === "tags") {
    const items = (section.items || []).filter((i) => !isNA(i));
    if (items.length === 0) return;
    renderTagItems(doc, items, theme, fonts, sizes, margins, contentWidth, title);
    return;
  }

  if (section.layout === "text") {
    const content = (section.content || "").trim();
    if (!content || isNA(content)) return;

    drawSectionHeading(doc, title, theme, fonts, sizes, margins, contentWidth, 60);
    ensureSpace(doc, 30, margins.bottom);
    doc
      .font(fonts.regular)
      .fontSize(sizes.body)
      .fillColor(theme.colors.text)
      .text(content, margins.left, doc.y, {
        width: contentWidth,
        lineGap,
      });
    doc.y += 4;
    return;
  }

  // "entries" layout
  const entries = (section.entries || []).filter(
    (e) =>
      e &&
      !e.hidden &&
      (!isNA(e.title) ||
        !isNA(e.subtitle) ||
        (e.bullets && e.bullets.some((b) => !isNA(b))) ||
        !isNA(e.description))
  );
  if (entries.length === 0) return;

  drawSectionHeading(doc, title, theme, fonts, sizes, margins, contentWidth, 75);

  for (const entry of entries) {
    const entryTitle = isNA(entry.title) ? "" : entry.title.trim();
    const rawBullets =
      entry.bullets && entry.bullets.length > 0
        ? entry.bullets.filter((b) => !isNA(b))
        : !isNA(entry.description)
        ? getBulletLines(entry.description!)
        : [];
    const bullets = rawBullets.map(cleanBulletText).filter(Boolean);

    const subtitleParts: string[] = [];
    if (!isNA(entry.subtitle)) subtitleParts.push(entry.subtitle!.trim());
    if (!isNA(entry.location)) subtitleParts.push(entry.location!.trim());
    const subtitleLine = subtitleParts.join(" | ");

    const rightWidth = 2.0 * 72;
    const leftWidth = contentWidth - rightWidth;
    const dateText = !isNA(entry.date) ? entry.date!.trim() : "";

    doc.font(fonts.bold).fontSize(sizes.jobTitle);
    const titleH = entryTitle
      ? doc.heightOfString(entryTitle, { width: dateText ? leftWidth : contentWidth, lineGap })
      : 0;
    doc.font(fonts.regular).fontSize(sizes.body);
    const subH = subtitleLine
      ? doc.heightOfString(subtitleLine, { width: contentWidth, lineGap }) + 3
      : 0;
    const urlH = !isNA(entry.url)
      ? doc.heightOfString(entry.url!, { width: contentWidth, lineGap }) + 3
      : 0;
    const firstBulletH =
      bullets.length > 0
        ? doc.heightOfString(`• ${bullets[0]}`, {
            width: contentWidth - 12,
            lineGap,
          }) + 4
        : 0;

    ensureSpace(doc, titleH + subH + urlH + firstBulletH + 8, margins.bottom);

    if (entryTitle && dateText) {
      drawTwoColumnRow(
        doc,
        entryTitle,
        fonts.bold,
        sizes.jobTitle,
        theme.colors.primary,
        dateText,
        fonts.italic,
        sizes.meta,
        theme.colors.light,
        leftWidth,
        rightWidth,
        margins,
        sizes.jobTitle + 2
      );
    } else if (entryTitle) {
      doc
        .font(fonts.bold)
        .fontSize(sizes.jobTitle)
        .fillColor(theme.colors.primary)
        .text(entryTitle, margins.left, doc.y, { width: contentWidth });
      doc.y += 2;
    } else if (dateText) {
      doc
        .font(fonts.italic)
        .fontSize(sizes.meta)
        .fillColor(theme.colors.light)
        .text(dateText, margins.left, doc.y, { width: contentWidth });
      doc.y += 2;
    }

    if (subtitleLine) {
      doc
        .font(fonts.italic)
        .fontSize(sizes.body)
        .fillColor(theme.colors.secondary)
        .text(subtitleLine, margins.left, doc.y, { width: contentWidth });
      doc.y += 2;
    }

    if (!isNA(entry.url)) {
      const rawUrl = entry.url!.trim();
      const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      doc
        .font(fonts.regular)
        .fontSize(sizes.meta)
        .fillColor(theme.colors.primary)
        .text(rawUrl, margins.left, doc.y, {
          link: href,
          underline: true,
          width: contentWidth,
        });
      doc.y += 2;
    }

    if (bullets.length > 0) {
      drawBulletList(doc, bullets, theme, fonts, sizes, margins, contentWidth);
    }

    doc.y += 7;
  }
}

// ==========================================
// MAIN PDF BUILDER
// ==========================================

export interface PdfBufferWithMeta {
  buffer: Buffer;
  pageCount: number;
}

export async function buildPdfBufferWithMeta(
  resumeData: ResumeInput,
  styleConfig?: ResumeThemeConfig
): Promise<PdfBufferWithMeta> {
  const theme: ResumeThemeConfig = styleConfig || DEFAULT_THEME_CONFIG;
  const {
    sectionOrder,
    hiddenSections,
    sectionTitles,
    customSectionMap,
  } = resolveResumeSectionConfig(resumeData, theme);
  const fonts = getFontFamilyNames(theme.typography.fontFamily);
  const sizes = getFontSizes(theme.typography.fontSizeScale);
  const margins = getMargins(theme.layout.margins);
  const contentWidth = PAGE_WIDTH - margins.left - margins.right;

  const doc = new PDFDocument({
    size: "LETTER",
    margins: {
      top: margins.top,
      bottom: margins.bottom,
      left: margins.left,
      right: margins.right,
    },
    autoFirstPage: true,
    bufferPages: true,
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const pdfPromise = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => {
      resolve(Buffer.concat(chunks));
    });
    doc.on("error", reject);
  });

  const headerStyle =
    theme.layout.headerStyle ||
    (theme.layout.headerAlignment === "center" ? "stacked_center" : "stacked_left");
  const isCentered = headerStyle === "stacked_center";
  const professionalTitle =
    resumeData.professional_title?.trim() ||
    theme.layout.professionalTitle?.trim();

  // ===== CONTACT INFORMATION =====
  const contactParts: string[] = [];
  if (!isNA(resumeData.email)) contactParts.push(resumeData.email);
  if (!resumeData.hide_phone && !isNA(resumeData.phone)) {
    contactParts.push(resumeData.phone);
  }
  if (!resumeData.hide_location && !isNA(resumeData.location)) {
    contactParts.push(resumeData.location);
  }
  if (!isNA(resumeData.header_note)) {
    contactParts.push(resumeData.header_note!.trim());
  }

  // ===== LINKS =====
  const linkItems: { label: string; url: string }[] = !hiddenSections.has("links")
    ? normalizeLinksList(resumeData.links)
        .filter((item) => item.label.trim() || item.url.trim())
        .map((item) => ({
          label: item.label.trim() || item.url.trim(),
          url: normalizeLinkHref(item.url),
        }))
    : [];

  /**
   * Renders clickable hyperlinks on a single (or wrapped) aligned line across
   * left, center, and right header styles.
   */
  const renderClickableLinksLine = (
    items: { label: string; url: string }[],
    boxX: number,
    boxWidth: number,
    startY: number,
    align: "left" | "center" | "right",
  ): number => {
    if (items.length === 0) return startY;
    doc.font(fonts.regular).fontSize(sizes.contact);
    const separator = " | ";
    const sepWidth = doc.widthOfString(separator);
    const lineHeight = doc.currentLineHeight(true) + 2;

    // Group items into wrapped lines that fit boxWidth
    const lines: { label: string; url: string }[][] = [];
    let currentLine: { label: string; url: string }[] = [];
    let currentLineWidth = 0;

    for (const item of items) {
      const itemW = doc.widthOfString(item.label);
      const addW = currentLine.length === 0 ? itemW : sepWidth + itemW;
      if (currentLine.length > 0 && currentLineWidth + addW > boxWidth) {
        lines.push(currentLine);
        currentLine = [item];
        currentLineWidth = itemW;
      } else {
        currentLine.push(item);
        currentLineWidth += addW;
      }
    }
    if (currentLine.length > 0) lines.push(currentLine);

    let y = startY;
    for (const line of lines) {
      const totalWidth = line.reduce(
        (acc, item, i) =>
          acc + doc.widthOfString(item.label) + (i > 0 ? sepWidth : 0),
        0,
      );
      let cursorX = boxX;
      if (align === "center") {
        cursorX = boxX + Math.max(0, (boxWidth - totalWidth) / 2);
      } else if (align === "right") {
        cursorX = boxX + Math.max(0, boxWidth - totalWidth);
      }

      for (let i = 0; i < line.length; i++) {
        const item = line[i];
        const w = doc.widthOfString(item.label);
        doc
          .font(fonts.regular)
          .fontSize(sizes.contact)
          .fillColor(theme.colors.primary)
          .text(item.label, cursorX, y, {
            width: w + 4,
            link: item.url,
            underline: true,
            continued: false,
          });
        doc.y = y;
        cursorX += w;

        if (i < line.length - 1) {
          doc
            .font(fonts.regular)
            .fontSize(sizes.contact)
            .fillColor(theme.colors.secondary)
            .text(separator, cursorX, y, {
              width: sepWidth + 4,
              continued: false,
            });
          doc.y = y;
          cursorX += sepWidth;
        }
      }
      y += lineHeight;
    }

    doc.y = y;
    return y;
  };

  if (headerStyle === "split_twocol") {
    // Two-Column Modern ATS Header
    const leftWidth = Math.floor(contentWidth * 0.58);
    const rightWidth = contentWidth - leftWidth - 10;
    const rightX = margins.left + leftWidth + 10;
    const topY = margins.top;

    // LEFT: Name & Professional Title
    let leftEndY = topY;
    if (resumeData.name) {
      doc
        .font(fonts.bold)
        .fontSize(sizes.name * 0.95)
        .fillColor(theme.colors.primary)
        .text(resumeData.name.toUpperCase(), margins.left, topY, {
          width: leftWidth,
          align: "left",
        });
      leftEndY = doc.y;
    }
    if (professionalTitle) {
      doc
        .font(fonts.bold)
        .fontSize(sizes.heading)
        .fillColor(theme.colors.secondary)
        .text(professionalTitle, margins.left, leftEndY + 2, {
          width: leftWidth,
          align: "left",
        });
      leftEndY = doc.y;
    }

    // RIGHT: Contact Info & Links (right-aligned)
    let rightEndY = topY;
    if (contactParts.length > 0) {
      doc
        .font(fonts.regular)
        .fontSize(sizes.contact)
        .fillColor(theme.colors.secondary)
        .text(contactParts.join(" | "), rightX, topY, {
          width: rightWidth,
          align: "right",
        });
      rightEndY = doc.y;
    }

    if (linkItems.length > 0) {
      rightEndY = renderClickableLinksLine(
        linkItems,
        rightX,
        rightWidth,
        rightEndY + 2,
        "right",
      );
    }

    doc.y = Math.max(leftEndY, rightEndY) + 8;
  } else {
    // Stacked (Left or Center)
    if (resumeData.name) {
      doc
        .font(fonts.bold)
        .fontSize(sizes.name)
        .fillColor(theme.colors.primary)
        .text(resumeData.name.toUpperCase(), margins.left, margins.top, {
          width: contentWidth,
          align: isCentered ? "center" : "left",
        });
      doc.moveDown(0.15);
    }

    if (professionalTitle) {
      doc
        .font(fonts.bold)
        .fontSize(sizes.heading + 1)
        .fillColor(theme.colors.secondary)
        .text(professionalTitle, margins.left, doc.y, {
          width: contentWidth,
          align: isCentered ? "center" : "left",
        });
      doc.moveDown(0.2);
    }

    if (contactParts.length > 0) {
      doc
        .font(fonts.regular)
        .fontSize(sizes.contact)
        .fillColor(theme.colors.secondary)
        .text(contactParts.join(" | "), margins.left, doc.y, {
          width: contentWidth,
          align: isCentered ? "center" : "left",
        });
      doc.y += 2;
    }

    if (linkItems.length > 0) {
      renderClickableLinksLine(
        linkItems,
        margins.left,
        contentWidth,
        doc.y,
        isCentered ? "center" : "left",
      );
      doc.y += 2;
    }
  }

  // ===== DYNAMIC SECTIONS =====
  for (const section of sectionOrder) {
    if (hiddenSections.has(section)) continue;

    const customSec = customSectionMap.get(section);
    if (customSec) {
      const customTitle = (
        customSec.title ||
        sectionTitles[section] ||
        "CUSTOM SECTION"
      ).toUpperCase();
      renderCustomSection(
        doc,
        customSec,
        theme,
        fonts,
        sizes,
        margins,
        contentWidth,
        customTitle
      );
      continue;
    }

    const resolvedLabel = sectionTitles[section];
    const hasCustomTitle =
      resolvedLabel && resolvedLabel !== PREDEFINED_SECTION_LABELS[section];
    const title = (
      hasCustomTitle
        ? resolvedLabel
        : DEFAULT_PDF_SECTION_TITLES[section] || section
    ).toUpperCase();

    switch (section) {
      case "summary":
        renderSummary(
          doc,
          resumeData,
          theme,
          fonts,
          sizes,
          margins,
          contentWidth,
          title
        );
        break;
      case "skills":
        renderSkills(
          doc,
          resumeData,
          theme,
          fonts,
          sizes,
          margins,
          contentWidth,
          title
        );
        break;
      case "experience":
        renderExperience(
          doc,
          resumeData,
          theme,
          fonts,
          sizes,
          margins,
          contentWidth,
          title
        );
        break;
      case "education":
        renderEducation(
          doc,
          resumeData,
          theme,
          fonts,
          sizes,
          margins,
          contentWidth,
          title
        );
        break;
      case "projects":
        renderProjects(
          doc,
          resumeData,
          theme,
          fonts,
          sizes,
          margins,
          contentWidth,
          title
        );
        break;
      case "certifications":
        renderCertifications(
          doc,
          resumeData,
          theme,
          fonts,
          sizes,
          margins,
          contentWidth,
          title
        );
        break;
      case "languages":
        renderLanguages(
          doc,
          resumeData,
          theme,
          fonts,
          sizes,
          margins,
          contentWidth,
          title
        );
        break;
    }
  }

  // Capture page count from buffered pages before finalizing the stream
  const pageCount = doc.bufferedPageRange()?.count || 1;

  // Finalize PDF
  doc.end();
  const buffer = await pdfPromise;
  return { buffer, pageCount };
}

export async function buildPdfBuffer(
  resumeData: ResumeInput,
  styleConfig?: ResumeThemeConfig
): Promise<Buffer> {
  const { buffer } = await buildPdfBufferWithMeta(resumeData, styleConfig);
  return buffer;
}

// ==========================================
// COVER LETTER PDF GENERATOR
// ==========================================

export interface CoverLetterPdfInput {
  candidate: {
    name?: string;
    email?: string;
    phone?: string;
    location?: string;
    links?: Links | null;
  };
  company: string;
  jobTitle: string;
  content: string;
  date?: string;
}

/**
 * Compiles a pixel-perfect, ATS-standard Cover Letter PDF using PDFKit.
 * Harmonizes with the candidate's active ResumeThemeConfig styling.
 */
export async function buildCoverLetterPdfBuffer(
  input: CoverLetterPdfInput,
  styleConfig?: ResumeThemeConfig
): Promise<Buffer> {
  const theme: ResumeThemeConfig = styleConfig || DEFAULT_THEME_CONFIG;
  const fonts = getFontFamilyNames(theme.typography.fontFamily);
  const sizes = getFontSizes(theme.typography.fontSizeScale);
  const margins = getMargins(theme.layout.margins);
  const contentWidth = PAGE_WIDTH - margins.left - margins.right;

  const doc = new PDFDocument({
    size: "LETTER",
    margins: {
      top: margins.top,
      bottom: margins.bottom,
      left: margins.left,
      right: margins.right,
    },
    autoFirstPage: true,
    bufferPages: true,
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const pdfPromise = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  // 1. Candidate Letterhead Header
  const candidateName = input.candidate.name?.trim() || "Candidate";
  doc
    .font(fonts.bold)
    .fontSize(sizes.name * 0.9)
    .fillColor(theme.colors.primary)
    .text(candidateName.toUpperCase(), margins.left, margins.top, {
      width: contentWidth,
      align: "left",
    });
  doc.moveDown(0.2);

  // Contact line
  const contactParts: string[] = [];
  if (input.candidate.email && !isNA(input.candidate.email)) contactParts.push(input.candidate.email);
  if (input.candidate.phone && !isNA(input.candidate.phone)) contactParts.push(input.candidate.phone);
  if (input.candidate.location && !isNA(input.candidate.location)) contactParts.push(input.candidate.location);
  for (const linkItem of normalizeLinksList(input.candidate.links)) {
    contactParts.push(linkItem.label.trim() || linkItem.url.trim());
  }

  if (contactParts.length > 0) {
    doc
      .font(fonts.regular)
      .fontSize(sizes.contact)
      .fillColor(theme.colors.secondary)
      .text(contactParts.join("  |  "), margins.left, doc.y, {
        width: contentWidth,
        align: "left",
      });
    doc.y += 4;
  }

  // Divider Rule
  const ruleY = doc.y + 4;
  doc
    .moveTo(margins.left, ruleY)
    .lineTo(PAGE_WIDTH - margins.right, ruleY)
    .strokeColor(theme.colors.divider)
    .lineWidth(theme.layout.dividerThickness || 1)
    .stroke();
  doc.y = ruleY + 16;

  // 2. Date & Recipient Details
  const displayDate =
    input.date ||
    new Date().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });

  const lineGap =
    theme.typography.lineSpacing === "tight"
      ? 1.5
      : theme.typography.lineSpacing === "relaxed"
      ? 3.5
      : 2.5;

  doc
    .font(fonts.regular)
    .fontSize(sizes.body)
    .fillColor(theme.colors.secondary)
    .text(displayDate, margins.left, doc.y, { width: contentWidth });
  doc.y += 12;

  // Recipient block
  doc
    .font(fonts.bold)
    .fontSize(sizes.body)
    .fillColor(theme.colors.text)
    .text("Hiring Team", margins.left, doc.y, { width: contentWidth });
  doc.y += 2;
  doc
    .font(fonts.regular)
    .fontSize(sizes.body)
    .fillColor(theme.colors.secondary)
    .text(input.company, margins.left, doc.y, { width: contentWidth });
  doc.y += 14;

  // Subject line
  doc
    .font(fonts.bold)
    .fontSize(sizes.body + 0.5)
    .fillColor(theme.colors.primary)
    .text(`RE: Application for ${input.jobTitle}`, margins.left, doc.y, {
      width: contentWidth,
    });
  doc.y += 14;

  // 3. Body Content
  // Split raw content by double-newlines (paragraphs)
  const rawParagraphs = input.content
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const para of rawParagraphs) {
    const isSignOff =
      /^sincerely,|^best regards,|^regards,|^thank you,/i.test(para);

    if (isSignOff) {
      doc.y += 8;
    }

    doc
      .font(fonts.regular)
      .fontSize(sizes.body)
      .fillColor(theme.colors.text)
      .text(para, margins.left, doc.y, {
        width: contentWidth,
        lineGap,
        align: "left",
      });
    doc.y += 10;
  }

  doc.end();
  return await pdfPromise;
}
