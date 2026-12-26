"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ProviderModelSelector, isLocalhostEndpointUrl } from "@/components/ai/ProviderModelSelector";
import CostCard from "@/components/settings/finding/CostCard";
import { NumberSlider } from "@/components/settings/finding/DailyNumbers";
import { SettingsCard } from "@/components/settings/SettingsPrimitives";
import { PROVIDER_DEFINITIONS, isKnownProvider, resolveModelCatalogEntry } from "@/lib/setup/modelCatalog";
import { DEFAULT_DAILY_RESUMES } from "@/lib/setup/setupSteps";
import type { LLMProvider, LLMTier } from "@/types";
import { SetupKeyField } from "./SetupKeyField";
import { SetupStepLayout, setupGhostButton, setupPrimaryButton, stepEyebrow } from "./SetupLayout";

export interface MainAiConfig {
  apiKey: string;
  model: string;
  provider: string;
  baseUrl?: string;
  tier: LLMTier;
  maxRpm: number;
  requestDelaySeconds: number;
  /** Null until the user picks a number. */
  resumesPerDay: number | null;
}

/** Fits the small free plans. */
const FREE_DAILY_RESUMES = 2;
/** Job sites aren't picked yet, so the cost of sorting is worked out for a usual number. */
const USUAL_SITES = 3;

/** Second half of the AI step: the AI that explains matches and writes. */
export function Step2MainAi({
  aiConnected,
  googleConnected,
  config,
  onBack,
  onNextStep,
  onSuccess,
}: {
  aiConnected: boolean;
  /** Google sorts the jobs, and its key works for Gemini too. */
  googleConnected: boolean;
  config: MainAiConfig;
  onBack: () => void;
  onNextStep: () => void;
  onSuccess: (config: MainAiConfig) => void;
}) {
  const [provider, setProvider] = useState(config.provider);
  const [model, setModel] = useState(config.model);
  const [baseUrl, setBaseUrl] = useState(config.baseUrl ?? "");
  const [tierChoice, setTierChoice] = useState<LLMTier>(config.tier);
  const [resumes, setResumes] = useState(config.resumesPerDay);
  const [key, setKey] = useState("");
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const known: LLMProvider = isKnownProvider(provider) ? provider : "gemini";
  const service = PROVIDER_DEFINITIONS[known];
  const entry = useMemo(() => resolveModelCatalogEntry(provider, model), [provider, model]);
  const tier: LLMTier = entry.supportsFreeTier ? tierChoice : "paid";
  const free = tier === "free";
  const resumesPerDay = resumes ?? (free ? FREE_DAILY_RESUMES : DEFAULT_DAILY_RESUMES);
  const onThisComputer = known === "openai_compatible" && isLocalhostEndpointUrl(baseUrl);
  const sharesGoogleKey = googleConnected && known === "gemini";
  const savedKey = aiConnected && provider === config.provider && (config.baseUrl ?? "") === baseUrl.trim();
  const needsKey = !savedKey && !sharesGoogleKey && !onThisComputer;
  const ready = Boolean(model.trim()) && (known !== "openai_compatible" || Boolean(baseUrl.trim()));
  const unchanged = savedKey && !key.trim() && model === config.model && tier === config.tier && resumes === config.resumesPerDay;

  const connect = async (typed: string) => {
    if (testing || !ready || (needsKey && !typed.trim())) return;
    setTesting(true);
    setError(null);
    const next: MainAiConfig = {
      apiKey: typed.trim(),
      model: model.trim(),
      provider: known,
      baseUrl: known === "openai_compatible" ? baseUrl.trim() : undefined,
      tier,
      maxRpm: free ? entry.recommendedFreeRpm : 60,
      requestDelaySeconds: free ? entry.recommendedFreeDelaySeconds : entry.recommendedPaidDelaySeconds || 1,
      resumesPerDay,
    };
    try {
      // A blank key uses the saved one of this service, or Google's for Gemini.
      for (const url of ["/api/settings/test-llm", "/api/setup/ai"]) {
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) throw new Error(data?.error || "That didn't work. Check the key and try again.");
      }
      toast.success(`${service.shortName} works`, { description: "Saved." });
      onSuccess(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Check the key and try again.");
      setTesting(false);
    }
  };

  const pick = (id: LLMProvider, defaultModel: string, defaultBaseUrl?: string) => {
    setProvider(id);
    setModel(defaultModel);
    setBaseUrl(id === "openai_compatible" ? (defaultBaseUrl ?? baseUrl) : "");
    setKey("");
    setError(null);
  };

  return (
    <SetupStepLayout
      eyebrow={stepEyebrow(2)}
      title="Choose your main AI"
      description="It explains why a job fits you, and writes your resumes and letters."
      width="xl"
      headerAside={
        aiConnected ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-3 py-1 text-xs font-semibold text-success-soft-foreground">
            <CheckCircle2 className="size-3.5 text-success" aria-hidden /> Connected
          </span>
        ) : undefined
      }
      footer={
        <>
          <button type="button" onClick={onBack} disabled={testing} className={setupGhostButton}>
            <ArrowLeft className="size-4" /> Back
          </button>
          <button
            type="button"
            onClick={() => (unchanged ? onNextStep() : void connect(key))}
            disabled={testing || !ready || (needsKey && !key.trim())}
            className={`${setupPrimaryButton} ml-auto`}
          >
            {testing && <Loader2 className="size-4 animate-spin" />}
            {testing ? "Testing…" : unchanged ? "Continue" : sharesGoogleKey && !key.trim() ? "Use Gemini for this too" : "Test and continue"}
            {!testing && <ArrowRight className="size-4" />}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          {sharesGoogleKey ? (
            <div className="flex items-start gap-3 rounded-2xl border border-success-border bg-success-soft/60 p-4 text-sm text-success-soft-foreground">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
              <div>
                <p className="text-pretty">Your Google key works for Gemini too, so you don&apos;t need another one. You can also pick a different AI below.</p>
                {error && (
                  <p className="mt-2 text-danger" role="alert">
                    {error}
                  </p>
                )}
              </div>
            </div>
          ) : (
            googleConnected && (
              <button
                type="button"
                onClick={() => pick("gemini", PROVIDER_DEFINITIONS.gemini.defaultModel)}
                className="text-sm font-semibold text-primary hover:text-primary-soft-foreground cursor-pointer"
              >
                Use Gemini for this too
              </button>
            )
          )}

          <ProviderModelSelector
            provider={provider}
            model={model}
            baseUrl={baseUrl}
            tier={tier}
            onSelectProvider={pick}
            onSelectModel={(m) => {
              setProvider(m.provider);
              setModel(m.id);
              setError(null);
            }}
            onCustomModelChange={(id) => {
              setModel(id);
              setError(null);
            }}
            onBaseUrlChange={(url) => {
              setBaseUrl(url);
              setError(null);
            }}
            onTierChange={setTierChoice}
          />

          {!sharesGoogleKey && (
            <SetupKeyField
              key={known}
              provider={known}
              value={key}
              onChange={(value) => {
                setKey(value);
                setError(null);
              }}
              onPasted={(value) => void connect(value)}
              testing={testing}
              error={error}
              saved={savedKey}
              optional={onThisComputer}
            />
          )}
        </div>

        <div className="space-y-5 lg:sticky lg:top-6 lg:col-span-5">
          <SettingsCard>
            <NumberSlider label="Resumes written a day" hint="For jobs you mark as interested." value={resumesPerDay} max={12} onChange={setResumes} />
          </SettingsCard>
          <CostCard model={entry} tier={tier} sorts={!googleConnected && known !== "gemini"} sites={USUAL_SITES} resumes={resumesPerDay} />
        </div>
      </div>
    </SetupStepLayout>
  );
}
