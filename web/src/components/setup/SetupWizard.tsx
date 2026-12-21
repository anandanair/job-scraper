"use client";

import React, { useState, useEffect } from "react";
import { SetupMobileHeader, SetupSidebar } from "./SetupLayout";
import { Step1Database } from "./Step1Database";
import { Step2AiEngine } from "./Step2AiEngine";
import { Step3Resume } from "./Step3Resume";
import { Step4LookFor } from "./Step4LookFor";
import { FirstRunScreen } from "./FirstRunScreen";
import { AppSettings } from "@/types";
import { DEFAULT_DAILY_JOBS, DEFAULT_DAILY_RESUMES, SetupStep, clampSetupStep } from "@/lib/setup/setupSteps";

interface SetupWizardProps {
  initialStep?: SetupStep;
  initialSupabaseConnected?: boolean;
  initialSupabaseUrl?: string;
  initialSupabaseServiceRoleKey?: string;
  initialMissingTables?: string[];
  initialAiConnected?: boolean;
  initialAiApiKey?: string;
  initialAiModel?: string;
  initialAiProvider?: string;
  initialAiBaseUrl?: string | null;
  initialAiTier?: "free" | "paid";
  initialSettings?: AppSettings | null;
  /** Database mode already chosen ("local" | "supabase"), or null before setup. */
  initialDbMode?: "local" | "supabase" | null;
  /** False on Vercel: only the Supabase option is offered. */
  localDbSupported?: boolean;
}

export default function SetupWizard({
  initialStep = 1,
  initialSupabaseConnected = false,
  initialSupabaseUrl = "",
  initialSupabaseServiceRoleKey = "",
  initialMissingTables = [],
  initialAiConnected = false,
  initialAiApiKey = "",
  initialAiModel,
  initialAiProvider,
  initialAiBaseUrl,
  initialAiTier,
  initialSettings = null,
  initialDbMode = null,
  localDbSupported = true,
}: SetupWizardProps) {
  const [dbMode, setDbMode] = useState<"local" | "supabase" | null>(initialDbMode);
  const [currentStep, setCurrentStep] = useState<SetupStep>(initialStep);
  // Set once "Find my first jobs" saved everything: the wizard shows the first-run screen.
  const [firstRunSince, setFirstRunSince] = useState<string | null>(null);
  const [lookForKey, setLookForKey] = useState(0);
  const [supabaseConnected, setSupabaseConnected] = useState(initialSupabaseConnected);
  const [connectedSupabaseUrl, setConnectedSupabaseUrl] = useState(initialSupabaseUrl);
  const [connectedServiceRoleKey, setConnectedServiceRoleKey] = useState(initialSupabaseServiceRoleKey);
  const [missingTables, setMissingTables] = useState<string[]>(initialMissingTables);
  const [aiConnected, setAiConnected] = useState(initialAiConnected);
  const [savedSettings, setSavedSettings] = useState<AppSettings | null>(initialSettings);

  // AI Configuration from Step 2
  const [aiConfig, setAiConfig] = useState<{
    apiKey: string;
    model: string;
    provider: string;
    baseUrl?: string;
    tier: "free" | "paid";
    maxRpm: number;
    requestDelaySeconds: number;
    jobsPerDay: number;
    resumesPerDay: number;
  }>({
    apiKey: initialAiApiKey || "",
    model: initialAiModel || "gemini-3.8-flash",
    provider: initialAiProvider || "gemini",
    baseUrl: initialAiBaseUrl || undefined,
    tier: initialAiTier || "free",
    maxRpm: 4,
    requestDelaySeconds: 15,
    // Only a daily volume the user picked counts; per-run defaults from the database would show as 60 / 12.
    jobsPerDay: (initialSettings?.max_jobs_per_search?.daily_jobs as number) || DEFAULT_DAILY_JOBS,
    resumesPerDay: (initialSettings?.max_jobs_per_search?.daily_resumes as number) || DEFAULT_DAILY_RESUMES,
  });

  const [resumeReady, setResumeReady] = useState(initialStep >= 4);

  // Highest step the user can click into
  const maxAccessibleStep: SetupStep = resumeReady
    ? 4
    : aiConnected || !!aiConfig.apiKey
    ? 3
    : supabaseConnected
    ? 2
    : 1;

  // Restore active step and configuration on mount/refresh
  useEffect(() => {
    if (initialStep > 1) {
      setCurrentStep(initialStep);
      setSupabaseConnected(true);
      return;
    }

    // Client-side verification
    fetch("/api/setup/status")
      .then((res) => res.json())
      .then((data) => {
        if (data && "dbMode" in data) setDbMode(data.dbMode ?? null);
        if (data && data.missingTables && data.missingTables.length > 0) {
          setMissingTables(data.missingTables);
          setSupabaseConnected(false);
          setCurrentStep(1);
          if (data.supabaseUrl) setConnectedSupabaseUrl(data.supabaseUrl);
          if (data.supabaseServiceRoleKey) setConnectedServiceRoleKey(data.supabaseServiceRoleKey);
        } else if (data && data.supabaseConnected) {
          setSupabaseConnected(true);
          setMissingTables([]);
          if (data.supabaseUrl) setConnectedSupabaseUrl(data.supabaseUrl);
          if (data.supabaseServiceRoleKey) setConnectedServiceRoleKey(data.supabaseServiceRoleKey);
          if (data.hasAiKey) setAiConnected(true);
          if (data.hasResume) setResumeReady(true);
          if (data.savedSettings) {
            setSavedSettings(data.savedSettings);
            const s = data.savedSettings;
            setAiConfig((prev) => ({
              ...prev,
              apiKey: s.llm_api_key || prev.apiKey,
              model: s.llm_model || prev.model,
              provider: s.llm_provider || prev.provider,
              baseUrl: s.llm_base_url || prev.baseUrl,
              tier: s.llm_tier || prev.tier,
              maxRpm: s.llm_max_rpm || prev.maxRpm,
              requestDelaySeconds: s.llm_request_delay_seconds || prev.requestDelaySeconds,
              jobsPerDay:
                typeof s.max_jobs_per_search?.daily_jobs === "number"
                  ? s.max_jobs_per_search.daily_jobs
                  : prev.jobsPerDay,
              resumesPerDay:
                typeof s.max_jobs_per_search?.daily_resumes === "number"
                  ? s.max_jobs_per_search.daily_resumes
                  : prev.resumesPerDay,
            }));
          }

          if (data.step && data.step > 1) {
            setCurrentStep(clampSetupStep(data.step));
          } else {
            setCurrentStep(2);
          }
        }
      })
      .catch((err) => console.warn("Setup status fetch error:", err));
  }, [initialStep]);

  const updateStepRemote = (step: SetupStep) => {
    fetch("/api/setup/step", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ step }),
    }).catch(console.warn);
  };

  const handleStepTransition = (step: SetupStep) => {
    updateStepRemote(step);
    setCurrentStep(step);
  };

  // "No jobs found" → back to step 4 with what was just saved.
  const handleBroaden = async () => {
    try {
      const res = await fetch("/api/setup/status");
      const data = await res.json();
      if (data?.savedSettings) setSavedSettings(data.savedSettings);
    } catch {}
    setFirstRunSince(null);
    setLookForKey((k) => k + 1);
    setCurrentStep(4);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 lg:flex-row">
      <SetupSidebar
        currentStep={currentStep}
        finishing={Boolean(firstRunSince)}
        maxAccessibleStep={maxAccessibleStep}
        onStepClick={(step) => setCurrentStep(step)}
      />
      <SetupMobileHeader currentStep={currentStep} finishing={Boolean(firstRunSince)} />

        {/* Main step panel: each step owns a fixed header/footer and a scrolling body */}
        <section
          key={firstRunSince ? "first-run" : currentStep}
          className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-border/70 bg-card shadow-xs"
        >
          {!firstRunSince && currentStep === 1 && (
            <Step1Database
              supabaseConnected={supabaseConnected}
              connectedSupabaseUrl={connectedSupabaseUrl}
              connectedServiceRoleKey={connectedServiceRoleKey}
              initialMissingTables={missingTables}
              dbMode={dbMode}
              localDbSupported={localDbSupported}
              onConnected={(url) => {
                setDbMode("supabase");
                setSupabaseConnected(true);
                setMissingTables([]);
                if (url) setConnectedSupabaseUrl(url);
              }}
              onLocalReady={() => {
                setDbMode("local");
                setSupabaseConnected(true);
                setMissingTables([]);
                setConnectedSupabaseUrl("");
                setConnectedServiceRoleKey("");
                handleStepTransition(2);
              }}
              onNextStep={() => handleStepTransition(2)}
            />
          )}

          {!firstRunSince && currentStep === 2 && (
            <Step2AiEngine
              supabaseConnected={supabaseConnected}
              connectedSupabaseUrl={connectedSupabaseUrl}
              aiConnected={aiConnected}
              savedModel={aiConfig.model}
              savedProvider={aiConfig.provider}
              savedBaseUrl={aiConfig.baseUrl}
              savedTier={aiConfig.tier}
              savedJobsPerDay={aiConfig.jobsPerDay}
              savedResumesPerDay={aiConfig.resumesPerDay}
              onBack={() => setCurrentStep(1)}
              onNextStep={() => handleStepTransition(3)}
              onSuccess={(data) => {
                setAiConfig(data);
                setAiConnected(true);
                handleStepTransition(3);
              }}
            />
          )}

          {firstRunSince ? (
            <FirstRunScreen since={firstRunSince} onBroaden={handleBroaden} />
          ) : (
            <>
              {currentStep === 3 && (
                <Step3Resume
                  onBack={() => setCurrentStep(2)}
                  onNext={() => {
                    setResumeReady(true);
                    handleStepTransition(4);
                  }}
                />
              )}

              {currentStep === 4 && (
                <Step4LookFor
                  key={lookForKey}
                  initialSettings={savedSettings}
                  localDatabase={dbMode === "local"}
                  onBack={() => setCurrentStep(3)}
                  onFinished={(startedAt) => setFirstRunSince(startedAt)}
                  githubProps={{
                    supabaseUrl: connectedSupabaseUrl,
                    supabaseServiceRoleKey: connectedServiceRoleKey,
                    llmApiKey: aiConfig.apiKey,
                    llmModel: aiConfig.model,
                    llmTier: aiConfig.tier,
                    llmProvider: aiConfig.provider,
                    initialJobsPerDay: aiConfig.jobsPerDay,
                    initialResumesPerDay: aiConfig.resumesPerDay,
                  }}
                />
              )}
            </>
          )}
        </section>
    </div>
  );
}
