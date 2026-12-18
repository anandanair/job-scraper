"use client";

import React, { useState, useEffect } from "react";
import { Sparkles } from "lucide-react";
import { SetupStepper } from "./SetupStepper";
import { Step1Database } from "./Step1Database";
import { Step2AiEngine } from "./Step2AiEngine";
import { Step3Resume } from "./Step3Resume";
import { Step4LookFor } from "./Step4LookFor";
import { FirstRunScreen } from "./FirstRunScreen";
import { AppSettings } from "@/types";
import { SETUP_STEP_COUNT, SetupStep, clampSetupStep } from "@/lib/setup/setupSteps";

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
}: SetupWizardProps) {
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
    jobsPerDay:
      (initialSettings?.max_jobs_per_search?.daily_jobs as number) ||
      (initialSettings?.jobs_to_score_per_run ? initialSettings.jobs_to_score_per_run * 6 : 10),
    resumesPerDay:
      (initialSettings?.max_jobs_per_search?.daily_resumes as number) ||
      (initialSettings?.jobs_to_customize_per_run ? initialSettings.jobs_to_customize_per_run * 6 : 2),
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
                  : s.jobs_to_score_per_run
                  ? s.jobs_to_score_per_run * 6
                  : prev.jobsPerDay,
              resumesPerDay:
                typeof s.max_jobs_per_search?.daily_resumes === "number"
                  ? s.max_jobs_per_search.daily_resumes
                  : s.jobs_to_customize_per_run
                  ? s.jobs_to_customize_per_run * 6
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
    <div className="py-6 px-2 sm:px-4 flex flex-col justify-center">
      <div className="max-w-7xl mx-auto w-full">
        {/* Wizard Header */}
        <div className="text-center mb-8">
          <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <Sparkles className="size-5" />
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Let&apos;s get you set up
          </h1>
          <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted-foreground">
            A few quick steps, then JobTrack finds jobs, scores them against your resume and helps you apply.
            {!firstRunSince && (
              <span className="font-medium text-foreground-secondary"> Step {currentStep} of {SETUP_STEP_COUNT}.</span>
            )}
          </p>
        </div>

        {/* Stepper Progress Bar */}
        {!firstRunSince && (
          <SetupStepper
            currentStep={currentStep}
            onStepClick={(step) => setCurrentStep(step)}
            maxAccessibleStep={maxAccessibleStep}
          />
        )}

        {/* Main Step Card Container */}
        <div className="rounded-3xl border border-border/70 bg-card p-5 shadow-xs sm:p-8">
          {!firstRunSince && currentStep === 1 && (
            <Step1Database
              supabaseConnected={supabaseConnected}
              connectedSupabaseUrl={connectedSupabaseUrl}
              connectedServiceRoleKey={connectedServiceRoleKey}
              initialMissingTables={missingTables}
              onConnected={(url) => {
                setSupabaseConnected(true);
                setMissingTables([]);
                if (url) setConnectedSupabaseUrl(url);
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
        </div>
      </div>
    </div>
  );
}
