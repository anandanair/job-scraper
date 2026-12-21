"use client";

import React, { useState, useMemo } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Key,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  ArrowRight,
} from "lucide-react";
import type { LLMProvider, LLMTier } from "@/types";
import {
  PROVIDER_DEFINITIONS,
  ModelDefinition,
  isKnownProvider,
  resolveModelCatalogEntry,
} from "@/lib/setup/modelCatalog";
import {
  ProviderModelSelector,
  isLocalhostEndpointUrl,
} from "@/components/ai/ProviderModelSelector";
import { Step2BudgetCalculator } from "./Step2BudgetCalculator";
import { DEFAULT_DAILY_JOBS, DEFAULT_DAILY_RESUMES } from "@/lib/setup/setupSteps";
import { SetupStepLayout, setupGhostButton, setupPrimaryButton, stepEyebrow } from "./SetupLayout";

interface Step2AiEngineProps {
  supabaseConnected: boolean;
  connectedSupabaseUrl: string;
  aiConnected?: boolean;
  savedModel?: string;
  savedProvider?: string;
  savedBaseUrl?: string | null;
  savedTier?: "free" | "paid";
  savedJobsPerDay?: number;
  savedResumesPerDay?: number;
  onBack: () => void;
  onNextStep: () => void;
  onSuccess: (data: {
    apiKey: string;
    model: string;
    provider: string;
    baseUrl?: string;
    tier: "free" | "paid";
    maxRpm: number;
    requestDelaySeconds: number;
    jobsPerDay: number;
    resumesPerDay: number;
  }) => void;
}

export function Step2AiEngine({
  aiConnected = false,
  savedModel,
  savedProvider,
  savedBaseUrl,
  savedTier = "free",
  savedJobsPerDay,
  savedResumesPerDay,
  onBack,
  onNextStep,
  onSuccess,
}: Step2AiEngineProps) {
  const [selectedProvider, setSelectedProvider] = useState<string>(
    () => savedProvider || "gemini"
  );
  const [selectedModelId, setSelectedModelId] = useState<string>(
    () => savedModel || "gemini-3.8-flash"
  );
  const [baseUrl, setBaseUrl] = useState<string>(() => savedBaseUrl || "");
  const [userTierPreference, setUserTierPreference] = useState<LLMTier>(
    () => savedTier || "free"
  );
  const [aiApiKey, setAiApiKey] = useState("");
  const [showAiApiKey, setShowAiApiKey] = useState(false);

  // Stable volume sliders: Initialized once to 10 jobs + 2 resumes (16 calls/day)
  const [calcJobsPerDay, setCalcJobsPerDay] = useState(() => savedJobsPerDay || DEFAULT_DAILY_JOBS);
  const [calcResumesPerDay, setCalcResumesPerDay] = useState(() => savedResumesPerDay || DEFAULT_DAILY_RESUMES);

  // Testing & saving state
  const [isTestingAi, setIsTestingAi] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);
  // Inline message under the key field when a key test fails.
  const [keyError, setKeyError] = useState<string | null>(null);

  const activeProviderMeta = useMemo(() => {
    const pid: LLMProvider = isKnownProvider(selectedProvider) ? selectedProvider : "gemini";
    return PROVIDER_DEFINITIONS[pid];
  }, [selectedProvider]);

  const resolvedModel = useMemo<ModelDefinition>(
    () => resolveModelCatalogEntry(selectedProvider, selectedModelId),
    [selectedProvider, selectedModelId]
  );

  const effectiveTier: LLMTier = useMemo(() => {
    return resolvedModel.supportsFreeTier ? userTierPreference : "paid";
  }, [resolvedModel, userTierPreference]);

  const isLocalhostOpenAICompatible =
    selectedProvider === "openai_compatible" && isLocalhostEndpointUrl(baseUrl);

  const handleSelectProvider = (
    provider: LLMProvider,
    defaultModel: string,
    defaultBaseUrl?: string
  ) => {
    setSelectedProvider(provider);
    setSelectedModelId(defaultModel);
    if (provider === "openai_compatible") {
      setBaseUrl(defaultBaseUrl ?? baseUrl);
    } else {
      setBaseUrl("");
    }
    setStep2Error(null);
  };

  const handleSelectModel = (m: ModelDefinition) => {
    setSelectedProvider(m.provider);
    setSelectedModelId(m.id);
    setStep2Error(null);
  };

  const handleTestAndSaveAi = async (keyOverride?: string) => {
    const trimmedModel = selectedModelId.trim();
    const trimmedBaseUrl = baseUrl.trim();
    const trimmedKey = (keyOverride ?? aiApiKey).trim();

    if (!isKnownProvider(selectedProvider)) {
      setStep2Error("Please select one of the supported AI providers above.");
      return;
    }

    if (!trimmedModel) {
      setStep2Error(`Please select or enter a model ID for ${activeProviderMeta.name}.`);
      return;
    }

    if (selectedProvider === "openai_compatible" && !trimmedBaseUrl) {
      setStep2Error("Please enter a Base URL for your OpenAI-Compatible endpoint.");
      return;
    }

    const activeRpm =
      effectiveTier === "free" && resolvedModel.supportsFreeTier
        ? resolvedModel.recommendedFreeRpm
        : 60;
    const activeDelay =
      effectiveTier === "free" && resolvedModel.supportsFreeTier
        ? resolvedModel.recommendedFreeDelaySeconds
        : resolvedModel.recommendedPaidDelaySeconds || 1;

    // If already configured and user didn't enter a new key (or using localhost), update settings and advance
    if (aiConnected && !trimmedKey && !isLocalhostOpenAICompatible) {
      try {
        await fetch("/api/setup/ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: trimmedModel,
            provider: selectedProvider,
            baseUrl: selectedProvider === "openai_compatible" ? trimmedBaseUrl : null,
            tier: effectiveTier,
            maxRpm: activeRpm,
            requestDelaySeconds: activeDelay,
            jobsPerDay: calcJobsPerDay,
            resumesPerDay: calcResumesPerDay,
          }),
        });
      } catch (err) {
        console.warn("Could not sync AI settings:", err);
      }

      onSuccess({
        apiKey: "",
        model: trimmedModel,
        provider: selectedProvider,
        baseUrl: selectedProvider === "openai_compatible" ? trimmedBaseUrl : undefined,
        tier: effectiveTier,
        maxRpm: activeRpm,
        requestDelaySeconds: activeDelay,
        jobsPerDay: calcJobsPerDay,
        resumesPerDay: calcResumesPerDay,
      });
      return;
    }

    if (!trimmedKey && !isLocalhostOpenAICompatible) {
      setStep2Error(`Please enter your ${activeProviderMeta.name} API key.`);
      return;
    }

    setStep2Error(null);
    setKeyError(null);
    setIsTestingAi(true);

    try {
      // 1. Perform lightweight ping test through unified LLM Gateway
      const testRes = await fetch("/api/settings/test-llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: selectedProvider,
          model: trimmedModel,
          apiKey: trimmedKey,
          baseUrl: selectedProvider === "openai_compatible" ? trimmedBaseUrl : undefined,
        }),
      });
      const testData = await testRes.json();

      if (!testRes.ok || !testData.success) {
        throw new Error(
          testData.error || "AI connection test failed. Check your API key, provider, and model ID."
        );
      }

      const latencyMs: number = testData.latencyMs || 250;

      // 2. Persist AI configuration to Supabase app_settings
      const saveRes = await fetch("/api/setup/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: trimmedKey,
          model: trimmedModel,
          provider: selectedProvider,
          baseUrl: selectedProvider === "openai_compatible" ? trimmedBaseUrl : null,
          tier: effectiveTier,
          maxRpm: activeRpm,
          requestDelaySeconds: activeDelay,
          jobsPerDay: calcJobsPerDay,
          resumesPerDay: calcResumesPerDay,
        }),
      });

      if (!saveRes.ok) {
        const saveData = await saveRes.json();
        console.warn("Failed to persist AI settings to Supabase:", saveData.error);
      }

      toast.success(`Your ${activeProviderMeta.shortName} key works`, {
        description: `${resolvedModel.name} answered in ${latencyMs}ms. Saved.`,
      });
      await new Promise((resolve) => setTimeout(resolve, 800));

      onSuccess({
        apiKey: trimmedKey,
        model: trimmedModel,
        provider: selectedProvider,
        baseUrl: selectedProvider === "openai_compatible" ? trimmedBaseUrl : undefined,
        tier: effectiveTier,
        maxRpm: activeRpm,
        requestDelaySeconds: activeDelay,
        jobsPerDay: calcJobsPerDay,
        resumesPerDay: calcResumesPerDay,
      });
    } catch (err: any) {
      setKeyError(err.message || "That key didn't work. Check it and try again.");
    } finally {
      setIsTestingAi(false);
    }
  };

  // Test as soon as a full-looking key is pasted, so people don't have to find the button.
  const handleKeyPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").trim();
    if (pasted.length < 20 || /\s/.test(pasted)) return;
    e.preventDefault();
    setAiApiKey(pasted);
    setKeyError(null);
    const readyToTest =
      !isTestingAi &&
      isKnownProvider(selectedProvider) &&
      Boolean(selectedModelId.trim()) &&
      (selectedProvider !== "openai_compatible" || Boolean(baseUrl.trim()));
    if (readyToTest) void handleTestAndSaveAi(pasted);
  };

  const canSubmitTest =
    !isTestingAi &&
    isKnownProvider(selectedProvider) &&
    Boolean(selectedModelId.trim()) &&
    (selectedProvider !== "openai_compatible" || Boolean(baseUrl.trim())) &&
    (Boolean(aiApiKey.trim()) || isLocalhostOpenAICompatible);

  const showContinueOnly = aiConnected && !aiApiKey.trim() && !isLocalhostOpenAICompatible;

  return (
    <SetupStepLayout
      eyebrow={stepEyebrow(2)}
      title="Connect your AI"
      description="Pick the AI service Shortlisted uses to score jobs and tailor resumes. Google Gemini has a free tier."
      width="xl"
      headerAside={
        aiConnected ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-3 py-1 text-xs font-semibold text-success-soft-foreground">
            <CheckCircle2 className="size-3.5 text-success" /> Connected
          </span>
        ) : undefined
      }
      footer={
        <>
          <button type="button" onClick={onBack} className={setupGhostButton}>
            <ArrowLeft className="size-4" /> Back
          </button>
          {showContinueOnly ? (
            <button type="button" onClick={onNextStep} className={`${setupPrimaryButton} ml-auto`}>
              Continue <ArrowRight className="size-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleTestAndSaveAi()}
              disabled={!canSubmitTest}
              className={`${setupPrimaryButton} ml-auto`}
            >
              {isTestingAi ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Testing your key…
                </>
              ) : (
                <>
                  Test my key and continue <ArrowRight className="size-4" />
                </>
              )}
            </button>
          )}
        </>
      }
    >
      {aiConnected && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-success-border bg-success-soft/60 p-4 text-sm text-success-soft-foreground">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
          <p>
            Your AI is set up with <strong>{savedModel || resolvedModel.name}</strong>. Change it below, or just continue.
          </p>
        </div>
      )}

      {step2Error && (
        <div className="mb-6 p-4 rounded-xl bg-danger-soft border border-danger-border text-danger-soft-foreground text-xs flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-danger shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">AI Connection Notice</p>
            <p className="mt-0.5">{step2Error}</p>
          </div>
        </div>
      )}


      {/* RESPONSIVE SIDE-BY-SIDE LAYOUT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: PROVIDER + MODEL + API KEY (7 Cols) */}
        <div className="lg:col-span-7 space-y-5">
          <ProviderModelSelector
            provider={selectedProvider}
            model={selectedModelId}
            baseUrl={baseUrl}
            tier={effectiveTier}
            onSelectProvider={handleSelectProvider}
            onSelectModel={handleSelectModel}
            onCustomModelChange={(val) => {
              setSelectedModelId(val);
              setStep2Error(null);
            }}
            onBaseUrlChange={(val) => {
              setBaseUrl(val);
              setStep2Error(null);
            }}
            onTierChange={setUserTierPreference}

          />

          {/* Dynamic API Key Input */}
          <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-xs">
            <label className="block text-xs font-bold text-foreground-secondary">
              {activeProviderMeta.keyName}
              {isLocalhostOpenAICompatible && (
                <span className="ml-1.5 text-[11px] font-medium text-success-soft-foreground">(Optional for localhost)</span>
              )}
            </label>

            {!aiConnected && activeProviderMeta.keySteps.length > 0 && (
              <ol className="mt-2 mb-3 space-y-1.5">
                {activeProviderMeta.keySteps.map((stepText, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs text-foreground-secondary">
                    <span className="mt-px flex size-4 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[10px] font-bold text-primary-soft-foreground">
                      {idx + 1}
                    </span>
                    <span>
                      {stepText}
                      {idx === 0 && activeProviderMeta.keyUrl && (
                        <a
                          href={activeProviderMeta.keyUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="ml-1.5 inline-flex items-center gap-1 font-semibold text-primary hover:text-primary-soft-foreground"
                        >
                          Open {activeProviderMeta.shortName}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            )}

            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-subtle-foreground">
                <Key className="w-4 h-4" />
              </div>
              <input
                type={showAiApiKey ? "text" : "password"}
                value={aiApiKey}
                onChange={(e) => {
                  setAiApiKey(e.target.value);
                  setKeyError(null);
                }}
                onPaste={handleKeyPaste}
                aria-invalid={Boolean(keyError)}
                placeholder={
                  aiConnected && !aiApiKey
                    ? "••••••••••••••••••••••••• (Key already saved & verified)"
                    : isLocalhostOpenAICompatible
                    ? "Optional for localhost servers (e.g. Ollama)"
                    : activeProviderMeta.keyPlaceholder
                }
                className="block w-full pl-10 pr-10 py-2.5 bg-muted border border-border-strong rounded-lg text-sm text-foreground focus:bg-card focus:ring-2 focus:ring-primary focus:border-primary font-mono"
              />
              <button
                type="button"
                onClick={() => setShowAiApiKey(!showAiApiKey)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-subtle-foreground hover:text-muted-foreground"
              >
                {showAiApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {isTestingAi && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Testing your key…
              </p>
            )}
            {keyError && !isTestingAi && (
              <p className="mt-1.5 flex items-start gap-1.5 text-xs text-danger" role="alert">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
                <span>{keyError}</span>
              </p>
            )}

            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {effectiveTier === "free" && resolvedModel.supportsFreeTier
                ? `Free tier key. Safe rate-limit delay will be set to ${resolvedModel.recommendedFreeDelaySeconds}s to prevent 429s.`
                : "Pay-as-you-go / custom key. Request delay will be set to 1s."}
            </p>
          </div>
        </div>

        {/* RIGHT COLUMN: REAL-TIME BUDGET CALCULATOR (5 Cols - Sticky on Desktop) */}
        <div className="lg:col-span-5 lg:sticky lg:top-6">
          <Step2BudgetCalculator
            model={resolvedModel}
            tier={effectiveTier}
            jobsPerDay={calcJobsPerDay}
            resumesPerDay={calcResumesPerDay}
            onChangeJobsPerDay={setCalcJobsPerDay}
            onChangeResumesPerDay={setCalcResumesPerDay}
          />
        </div>
      </div>

    </SetupStepLayout>
  );
}
