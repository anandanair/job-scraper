import type { Resume } from "@/types";

/** Rules for uploading a resume PDF, shared by setup step 3, Resume Studio and the upload route. */

export const MAX_RESUME_BYTES = 10 * 1024 * 1024;

/** Why this file can't be read, or null when it can. */
export function checkResumeFile(file: { name: string; type: string; size: number }): string | null {
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    return "That isn't a PDF. Save your resume as a PDF and try again.";
  }
  if (file.size > MAX_RESUME_BYTES) return "That file is over 10 MB. Try a smaller PDF.";
  return null;
}

/** Turns parser / AI errors into something a non-technical person can act on. */
export function friendlyUploadError(message: string | undefined, keyHint: string): string {
  const m = (message || "").toLowerCase();
  if (m.includes("readable text")) {
    return "We couldn't find any text in this PDF. It may be a scanned image. Try a PDF exported from Word or Google Docs.";
  }
  if (m.includes("429") || m.includes("quota") || m.includes("rate limit") || /resource.?exhausted/.test(m)) {
    return "Your AI key hit its limit for now. Wait a minute and try again.";
  }
  if (/api error \(5\d\d\)|overloaded|high demand|unavailable/.test(m)) {
    return "The AI service is busy right now. Your PDF is fine. Wait a minute and try again.";
  }
  if (m.includes("took too long")) {
    return "The AI took too long to answer. Your PDF is fine. Try again in a minute.";
  }
  if (/fetch failed|enotfound|econnrefused|econnreset|etimedout|getaddrinfo|connection error/.test(m)) {
    return "Shortlisted couldn't reach the AI service. Check your internet connection and try again.";
  }
  if (m.includes("resume map")) return message as string;
  if (m.includes("api key") || m.includes("401") || m.includes("403") || m.includes("unauthorized")) {
    return `Your AI key was refused. ${keyHint}`;
  }
  // Any other provider error (e.g. an unknown model) says nothing about the PDF.
  if (/(google gemini|openai|anthropic|fireworks ai|openai-compatible)( api)? error/.test(m)) {
    return "The AI service returned an error, so your resume wasn't read. Check your model in Settings, then try again.";
  }
  if (m.includes("pdf") || m.includes("10 mb") || m.includes("choose a") || m.includes("demo mode")) {
    return message as string;
  }
  return "We couldn't read this resume. Try another PDF. One exported from Word or Google Docs works best.";
}

/** Whether there's a saved resume that an upload would replace. */
export function hasSavedResume(resume: Partial<Resume> | null | undefined): boolean {
  if (!resume) return false;
  return Boolean(
    resume.name?.trim() || resume.summary?.trim() || resume.experience?.length || resume.skills?.length
  );
}

/** Tailoring settings are the user's preferences, not resume content: they survive a new upload. */
export function keepTailoringPreferences<T extends Partial<Resume>>(
  next: T,
  current: Partial<Resume> | null | undefined
): T {
  if (!current?.tailoring_preferences) return next;
  return { ...next, tailoring_preferences: current.tailoring_preferences };
}
