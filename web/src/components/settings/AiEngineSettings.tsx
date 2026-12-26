"use client";

import React, { useState, useMemo } from "react";
import {
  Key,
  Eye,
  EyeOff,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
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
import SorterSettings from "./SorterSettings";
import { SettingsCard, SettingsSectionHeader } from "./SettingsPrimitives";
import { DemoLock } from "@/components/demo/DemoLock";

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
      provider === "openai_compatible"
        ? defaultBaseUrl ?? settings.llm_base_url ?? ""
        : null
    );

    const modelEntry = resolveModelCatalogEntry(provider, defaultModel);
    if (modelEntry.supportsFreeTier) {
      const tier: LLMTier = settings.llm_tier === "paid" ? "paid" : "free";
      onChange("llm_tier", tier);
      onChange(
        "llm_request_delay_seconds",
        tier === "free"
          ? modelEntry.recommendedFreeDelaySeconds
          : modelEntry.recommendedPaidDelaySeconds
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
        tier === "free"
          ? model.recommendedFreeDelaySeconds
          : model.recommendedPaidDelaySeconds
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
    (settings.llm_provider !== "openai_compatible" ||
      Boolean(settings.llm_base_url?.trim())) &&
    (Boolean(settings.llm_api_key?.trim()) ||
      Boolean(settings.llm_api_key_set) ||
      isLocalhostOpenAICompatible);

  return (
    <DemoLock note="Demo mode uses your own AI settings. Exit the demo to change them.">
    <div className="space-y-5">
      <SettingsSectionHeader
        title="AI model"
        description="Your main AI explains matches and writes resumes and letters. A second, small one can sort the jobs."
      />

      {/* Provider, Model & Tier */}
      <SettingsCard>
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
      </SettingsCard>

      {/* API Key & Test Connection */}
      <SettingsCard className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <label
              htmlFor="settings-llm-api-key"
              className="block text-sm font-semibold text-foreground"
            >
              {activeProviderMeta.keyName}
              {isLocalhostOpenAICompatible && (
                <span className="ml-2 text-xs font-medium text-success-soft-foreground">
                  (Optional for localhost)
                </span>
              )}
            </label>
            <p className="text-xs text-muted-foreground mt-0.5">
              Kept on your side. Used to explain matches and write resumes, letters and interview prep.
            </p>
          </div>
          {knownProvider && activeProviderMeta.keyUrl && (
            <a
              href={activeProviderMeta.keyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <span>Get a key from {activeProviderMeta.shortName}</span>
              <ExternalLink className="size-3.5" />
            </a>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-subtle-foreground">
              <Key className="size-4" />
            </div>
            <input
              id="settings-llm-api-key"
              type={showApiKey ? "text" : "password"}
              value={settings.llm_api_key || ""}
              onChange={(e) => onChange("llm_api_key", e.target.value)}
              placeholder={
                settings.llm_api_key_set
                  ? `Saved key ${settings.llm_api_key_hint || ""} (leave blank to keep)`.replace(
                      "  ",
                      " "
                    )
                  : isLocalhostOpenAICompatible
                  ? "Optional for local servers (e.g. Ollama)"
                  : activeProviderMeta.keyPlaceholder
              }
              className="w-full rounded-xl border border-input bg-muted/40 py-2.5 pl-9 pr-10 font-mono text-xs sm:text-sm text-foreground placeholder:text-subtle-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              type="button"
              onClick={() => setShowApiKey(!showApiKey)}
              aria-label={showApiKey ? "Hide API key" : "Show API key"}
              className="absolute inset-y-0 right-0 flex items-center pr-3 text-subtle-foreground hover:text-foreground cursor-pointer"
            >
              {showApiKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>

          <button
            type="button"
            disabled={!canTestConnection}
            onClick={onTestConnection}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-border-strong bg-card px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {isTesting ? (
              <>
                <RefreshCw className="size-4 animate-spin text-primary" />
                <span>Testing...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="size-4 text-success" />
                <span>Test connection</span>
              </>
            )}
          </button>
        </div>
      </SettingsCard>

      <div id="sorting" className="scroll-mt-4">
        <SorterSettings settings={settings} onChange={onChange} />
      </div>
    </div>
    </DemoLock>
  );
}
