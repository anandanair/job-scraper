"use client";

import React, { useState, useEffect } from "react";
import { toast } from "sonner";
import { Sparkles, Loader2, ArrowRight, ArrowLeft, RefreshCw } from "lucide-react";
import { Resume, ResumeThemeConfig, ResumeStyleSetting } from "@/types";
import { DEFAULT_THEME_CONFIG } from "@/lib/resume-presets";
import ResumeStudioClient from "@/components/resume-studio/ResumeStudioClient";

interface Step4ResumeStudioProps {
  onBack: () => void;
  onNextStep: () => void;
}

export function Step4ResumeStudio({ onBack, onNextStep }: Step4ResumeStudioProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [baseResume, setBaseResume] = useState<Resume | null>(null);
  const [activeStyle, setActiveStyle] = useState<ResumeThemeConfig>(DEFAULT_THEME_CONFIG);
  const [savedPresets, setSavedPresets] = useState<ResumeStyleSetting[]>([]);

  const loadStudioData = async () => {
    setIsLoading(true);
    try {
      // 1. Fetch Master Base Resume
      const resumeRes = await fetch("/api/base-resume");
      if (resumeRes.ok) {
        const contentType = resumeRes.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          const resumeData = await resumeRes.json();
          setBaseResume(resumeData);
        }
      }

      // 2. Fetch Resume Style Presets & Active Style
      const styleRes = await fetch("/api/resume-style");
      if (styleRes.ok) {
        const contentType = styleRes.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          const styleData = await styleRes.json();
          const active = styleData.themeConfig || styleData.activeStyle;
          if (active) {
            setActiveStyle(active);
          }
          const presets = styleData.presets || styleData.savedPresets;
          if (presets && Array.isArray(presets)) {
            setSavedPresets(presets);
          }
        }
      }
    } catch (err: any) {
      console.error("Error loading resume studio data:", err);
      toast.error("Failed to load resume details. You can still customize or proceed.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadStudioData();
  }, []);

  return (
    <div className="flex flex-col space-y-4">
      {/* Studio Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-gradient-to-r from-primary-soft/80 via-card to-purple-soft/50 border border-primary-border rounded-2xl shadow-sm">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-soft/70 text-primary-soft-foreground text-[11px] font-bold uppercase tracking-wider mb-1">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            Step 5: Master Resume Studio & Typography
          </div>
          <h2 className="text-base font-bold text-foreground tracking-tight">
            Verify Parsed Details & Set Preferred ATS Style
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5 max-w-2xl">
            Review your extracted baseline profile below. Feel free to polish any text, adjust font sizes, margins, or color palettes. All settings saved here automatically calibrate future AI job-tailored resumes.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onBack}
            className="px-3.5 py-2 border border-border-strong text-foreground-secondary font-semibold rounded-xl text-xs hover:bg-muted transition flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <button
            type="button"
            onClick={onNextStep}
            className="px-5 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl text-xs shadow-md shadow-primary/20 transition flex items-center gap-1.5"
          >
            <span>Continue to Automation</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>


      {/* Main Studio Workspace */}
      {isLoading ? (
        <div className="h-[600px] flex flex-col items-center justify-center bg-muted/50 rounded-2xl border border-border">
          <Loader2 className="w-8 h-8 text-primary animate-spin mb-3" />
          <p className="text-sm font-semibold text-foreground-secondary">
            Loading your Master Resume & ATS Typography Studio...
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Preparing your profile fields, active ATS style, and live canvas preview.
          </p>
        </div>
      ) : (
        <div className="h-[760px] border border-border rounded-2xl overflow-hidden shadow-sm bg-card">
          <ResumeStudioClient
            initialBaseResume={baseResume}
            initialThemeConfig={activeStyle}
            initialSavedSettings={savedPresets}
            defaultTab="content"
          />
        </div>
      )}

      {/* Bottom Sticky Action Footer */}
      <div className="pt-2 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 border border-border-strong text-foreground-secondary font-semibold rounded-xl text-xs hover:bg-muted transition flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Preferences
        </button>
        <button
          type="button"
          onClick={onNextStep}
          className="px-6 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl text-xs shadow-md shadow-primary/20 transition flex items-center gap-2"
        >
          <span>Continue to Cloud Automation</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
