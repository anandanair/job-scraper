"use client";

import React, { useState, useMemo } from "react";
import {
  Key,
  Eye,
  EyeOff,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  Cpu,
} from "lucide-react";
import { AppSettings, LLMProvider, LLMTier } from "@/types";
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

interface AiEngineSettingsProps {
  settings: AppSettings;
  onChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onApplyTierPreset: (tier: LLMTier) => void;
  onTestConnection: () => Promise<void>;
  isTesting: boolean;
}

export function AiEngineSettings({
  settings,
  onChange,
  onApplyTierPreset,
  onTestConnection,
  isTesting,
}: AiEngineSettingsProps) {
  const [showApiKey, setShowApiKey] = useState(false);

  const knownProvider = isKnownProvider(settings.llm_provider);
  const activeProviderMeta = useMemo(() => {
    const pid: LLMProvider = knownProvider ? settings.llm_provider : "gemini";
    return PROVIDER_DEFINITIONS[pid];
  }, [knownProvider, settings.llm_provider]);

  const activeModel = useMemo<ModelDefinition>(
    () => resolveModelCatalogEntry(settings.llm_provider, settings.llm_model),
    [settings.llm_provider, settings.llm_model]
  );

  const isLocalhostOpenAICompatible =
    settings.llm_provider === "openai_compatible" &&
    isLocalhostEndpointUrl(settings.llm_base_url);

  const handleSelectProvider = (
    provider: LLMProvider,
    defaultModel: string,
    defaultBaseUrl?: string
  ) => {
    onChange("llm_provider", provider);
    onChange("llm_model", defaultModel);
    onChange(
      "llm_base_url",
      provider === "openai_compatible" ? defaultBaseUrl ?? settings.llm_base_url ?? "" : null
    );

    const modelEntry = resolveModelCatalogEntry(provider, defaultModel);
    if (modelEntry.supportsFreeTier) {
      const tier: LLMTier = settings.llm_tier === "paid" ? "paid" : "free";
      onChange("llm_tier", tier);
      onChange(
        "llm_request_delay_seconds",
        tier === "free" ? modelEntry.recommendedFreeDelaySeconds : modelEntry.recommendedPaidDelaySeconds
      );
      onChange("llm_max_rpm", tier === "free" ? modelEntry.recommendedFreeRpm : 60);
    } else {
      onChange("llm_tier", "paid");
      onChange("llm_request_delay_seconds", modelEntry.recommendedPaidDelaySeconds || 1);
      onChange("llm_max_rpm", 60);
    }
  };

  const handleSelectModel = (model: ModelDefinition) => {
    onChange("llm_provider", model.provider);
    onChange("llm_model", model.id);
    onChange("llm_base_url", null);

    if (model.supportsFreeTier) {
      const tier: LLMTier = settings.llm_tier === "paid" ? "paid" : "free";
      onChange("llm_tier", tier);
      onChange(
        "llm_request_delay_seconds",
        tier === "free" ? model.recommendedFreeDelaySeconds : model.recommendedPaidDelaySeconds
      );
      onChange("llm_max_rpm", tier === "free" ? model.recommendedFreeRpm : 60);
    } else {
      onChange("llm_tier", "paid");
      onChange("llm_request_delay_seconds", model.recommendedPaidDelaySeconds || 1);
      onChange("llm_max_rpm", 60);
    }
  };

  const handleCustomModelChange = (modelId: string) => {
    onChange("llm_model", modelId);
    onChange("llm_tier", "paid");
    onChange("llm_request_delay_seconds", 1);
    onChange("llm_max_rpm", 60);
  };

  const handleBaseUrlChange = (url: string) => {
    onChange("llm_base_url", url);
  };

  const canTestConnection =
    !isTesting &&
    knownProvider &&
    Boolean(settings.llm_model?.trim()) &&
    (settings.llm_provider !== "openai_compatible" || Boolean(settings.llm_base_url?.trim())) &&
    (Boolean(settings.llm_api_key?.trim()) || Boolean(settings.llm_api_key_set) || isLocalhostOpenAICompatible);

  return (
    <div className="space-y-6">
      {/* Active AI Summary Banner */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-primary-soft/80 via-card to-muted border border-primary-border shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary text-primary-foreground shadow-xs">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-primary-soft-foreground">
                Active AI Engine
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  knownProvider
                    ? "bg-success/12 text-success-soft-foreground border-success-border"
                    : "bg-warning/12 text-warning-soft-foreground border-warning-border"
                }`}
              >
                {knownProvider ? "Unified SDK Gateway" : "Action Required"}
              </span>
            </div>
            <p className="text-sm sm:text-base font-extrabold text-foreground mt-0.5">
              {knownProvider ? activeProviderMeta.name : `Unsupported (${settings.llm_provider || "none"})`} •{" "}
              <span className="font-mono text-primary-soft-foreground">{settings.llm_model || "Not set"}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-3 py-1 text-xs font-bold rounded-lg border ${
              activeModel.isCustomPricing
                ? "bg-surface-raised text-foreground-secondary border-border"
                : settings.llm_tier === "free" && activeModel.supportsFreeTier
                ? "bg-success-soft text-success-soft-foreground border-success-border"
                : "bg-primary-soft text-primary-soft-foreground border-primary-border"
            }`}
          >
            {activeModel.isCustomPricing
              ? "Custom / Provider-Billed"
              : settings.llm_tier === "free" && activeModel.supportsFreeTier
              ? "Free Tier (Unbilled)"
              : "Paid Pay-As-You-Go"}
          </span>
          <span className="text-xs text-muted-foreground font-mono">
            Delay: {settings.llm_request_delay_seconds}s
          </span>
        </div>
      </div>

      {/* 1 & 2. Provider-First Selection */}
      <div className="bg-card rounded-2xl shadow-xs border border-border p-5 sm:p-6">
        <ProviderModelSelector
          provider={settings.llm_provider}
          model={settings.llm_model}
          baseUrl={settings.llm_base_url}
          tier={settings.llm_tier}
          onSelectProvider={handleSelectProvider}
          onSelectModel={handleSelectModel}
          onCustomModelChange={handleCustomModelChange}
          onBaseUrlChange={handleBaseUrlChange}
          onTierChange={onApplyTierPreset}
        />
      </div>

      {/* 3. API Key & Live Connection Test */}
      <div className="bg-card rounded-2xl shadow-xs border border-border p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <label className="block text-xs font-bold text-foreground-secondary uppercase tracking-wider">
              3. {activeProviderMeta.keyName}
              {isLocalhostOpenAICompatible && (
                <span className="ml-2 text-[11px] font-semibold normal-case text-success-soft-foreground">
                  (Optional for localhost)
                </span>
              )}
            </label>
            <p className="text-xs text-muted-foreground mt-0.5">
              Saved in your Supabase database and used across scoring, tailoring, cover letters, and interview prep.
            </p>
          </div>
          {knownProvider && activeProviderMeta.keyUrl && (
            <a
              href={activeProviderMeta.keyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-bold text-primary hover:text-primary-soft-foreground inline-flex items-center gap-1 shrink-0"
            >
              <span>Get key from {activeProviderMeta.shortName}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-subtle-foreground">
              <Key className="w-4 h-4" />
            </div>
            <input
              type={showApiKey ? "text" : "password"}
              value={settings.llm_api_key || ""}
              onChange={(e) => onChange("llm_api_key", e.target.value)}
              placeholder={
                settings.llm_api_key_set
                  ? `Saved key ${settings.llm_api_key_hint || ""} (leave blank to keep it)`.replace("  ", " ")
                  : isLocalhostOpenAICompatible
                  ? "Optional for localhost servers (e.g. Ollama)"
                  : activeProviderMeta.keyPlaceholder
              }
              className="w-full pl-9 pr-10 py-2.5 text-xs sm:text-sm rounded-xl border border-border-strong focus:outline-none focus:ring-2 focus:ring-primary font-mono"
            />
            <button
              type="button"
              onClick={() => setShowApiKey(!showApiKey)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-subtle-foreground hover:text-muted-foreground"
            >
              {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="button"
            disabled={!canTestConnection}
            onClick={onTestConnection}
            className="px-4 py-2.5 rounded-xl border border-border-strong bg-card hover:bg-muted text-foreground-secondary text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            {isTesting ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                <span>Testing Connection...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 text-success" />
                <span>Test Live Connection</span>
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
}
