import { describe, expect, it } from "vitest";
import {
  MAX_RESUME_BYTES,
  checkResumeFile,
  friendlyUploadError,
  hasSavedResume,
  keepTailoringPreferences,
} from "./resumeUpload";
import type { TailoringPreferences } from "@/types";

const prefs: TailoringPreferences = { target_length: "1_page", focus_tone: "impact_metrics" };

describe("checkResumeFile", () => {
  const pdf = { name: "cv.pdf", type: "application/pdf", size: 1000 };

  it("accepts a PDF, even without a mime type", () => {
    expect(checkResumeFile(pdf)).toBeNull();
    expect(checkResumeFile({ ...pdf, name: "CV.PDF", type: "" })).toBeNull();
  });

  it("rejects other files and files over 10 MB", () => {
    expect(checkResumeFile({ ...pdf, name: "cv.docx", type: "" })).toContain("isn't a PDF");
    expect(checkResumeFile({ ...pdf, size: MAX_RESUME_BYTES + 1 })).toContain("over 10 MB");
  });
});

describe("friendlyUploadError", () => {
  it("adds where to fix a refused key", () => {
    expect(friendlyUploadError("401 Unauthorized", "Check it in Settings.")).toBe(
      "Your AI key was refused. Check it in Settings."
    );
  });

  it("doesn't blame the PDF when the AI service fails", () => {
    const busy =
      'Google Gemini API error (503): {"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}';
    expect(friendlyUploadError(busy, "")).toContain("busy right now");
    expect(friendlyUploadError("OpenAI took too long to answer (over 120s).", "")).toContain("took too long");
    expect(friendlyUploadError("Google Gemini error: fetch failed", "")).toContain("couldn't reach");
    expect(friendlyUploadError("Anthropic API error (404): model not found", "")).toContain("AI service returned");
  });

  it("falls back to a plain message", () => {
    expect(friendlyUploadError(undefined, "")).toContain("couldn't read this resume");
  });
});

describe("hasSavedResume", () => {
  it("is false when nothing is saved", () => {
    expect(hasSavedResume(null)).toBe(false);
    expect(hasSavedResume({ name: " ", experience: [], skills: [] })).toBe(false);
  });

  it("is true when there's content to lose", () => {
    expect(hasSavedResume({ name: "Jane" })).toBe(true);
    expect(hasSavedResume({ skills: ["SQL"] })).toBe(true);
  });
});

describe("keepTailoringPreferences", () => {
  it("carries the saved settings onto the new resume", () => {
    expect(keepTailoringPreferences({ name: "New" }, { name: "Old", tailoring_preferences: prefs })).toEqual({
      name: "New",
      tailoring_preferences: prefs,
    });
  });

  it("leaves the new resume as it is when there are none", () => {
    expect(keepTailoringPreferences({ name: "New" }, null)).toEqual({ name: "New" });
  });
});
