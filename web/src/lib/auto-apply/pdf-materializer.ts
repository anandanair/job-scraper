import fs from "fs";
import os from "os";
import path from "path";
import { buildCoverLetterPdfBuffer, buildPdfBuffer } from "@/lib/pdf";
import { DEFAULT_THEME_CONFIG } from "@/lib/resume-presets";
import { CoverLetter, Job, Resume, ResumeThemeConfig } from "@/types";

export interface MaterializedApplicationDocs {
  tempDir: string;
  resumePdfPath: string;
  coverLetterPdfPath: string | null;
  coverLetterText: string | null;
  usedCustomizedResume: boolean;
}

function safeFileSegment(input: string, fallback: string): string {
  const cleaned = (input || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

/**
 * Compiles ATS PDFs in memory using JobTrack's PDFKit engine and writes short-lived temp files
 * strictly for Playwright `setInputFiles` / browser upload. Always call `cleanupSessionDocuments` when done.
 */
export async function materializeApplicationDocuments(params: {
  sessionId: string;
  job: Pick<Job, "company" | "job_title">;
  baseResume: Resume;
  customizedResume?: Resume | null;
  coverLetter?: CoverLetter | null;
  activeStyle?: ResumeThemeConfig | null;
}): Promise<MaterializedApplicationDocs> {
  const { sessionId, job, baseResume, customizedResume, coverLetter, activeStyle } = params;

  const sourceResume = customizedResume || baseResume;
  const themeConfig: ResumeThemeConfig =
    customizedResume?.theme_config || activeStyle || DEFAULT_THEME_CONFIG;

  const {
    id: _id,
    created_at: _ca,
    parsed_at: _pa,
    last_updated: _lu,
    resume_link: _rl,
    theme_config: _tc,
    ...cleanResumeData
  } = sourceResume;

  const tempDir = path.join(os.tmpdir(), "jobtrack-auto-apply", safeFileSegment(sessionId, "session"));
  fs.mkdirSync(tempDir, { recursive: true });

  const candidateSlug = safeFileSegment(sourceResume.name || "Candidate", "Candidate");
  const companySlug = safeFileSegment(job.company || "Company", "Company");

  const resumeBuffer = await buildPdfBuffer(cleanResumeData, themeConfig);
  const resumePdfPath = path.join(tempDir, `${candidateSlug}_Resume.pdf`);
  fs.writeFileSync(resumePdfPath, resumeBuffer);

  let coverLetterPdfPath: string | null = null;
  const coverLetterText = coverLetter?.content?.trim() || null;

  if (coverLetterText) {
    const coverBuffer = await buildCoverLetterPdfBuffer(
      {
        candidate: {
          name: baseResume.name || sourceResume.name,
          email: baseResume.email || sourceResume.email,
          phone: baseResume.phone || sourceResume.phone,
          location: baseResume.location || sourceResume.location,
          links: baseResume.links || sourceResume.links,
        },
        company: job.company,
        jobTitle: job.job_title,
        content: coverLetterText,
      },
      themeConfig
    );
    coverLetterPdfPath = path.join(tempDir, `${candidateSlug}_Cover_Letter_${companySlug}.pdf`);
    fs.writeFileSync(coverLetterPdfPath, coverBuffer);
  }

  return {
    tempDir,
    resumePdfPath,
    coverLetterPdfPath,
    coverLetterText,
    usedCustomizedResume: Boolean(customizedResume),
  };
}

export function cleanupSessionDocuments(sessionId: string): void {
  const tempDir = path.join(
    os.tmpdir(),
    "jobtrack-auto-apply",
    safeFileSegment(sessionId, "session")
  );
  try {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  } catch (err) {
    console.warn(`[AutoApply] Failed to cleanup temp dir ${tempDir}:`, err);
  }
}
