"use client";

import React, { useState, useMemo } from "react";
import {
  Key,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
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
  testResult: {
    success: boolean;
    message?: string;
    error?: string;
    latencyMs?: number;
  } | null;
}

export function AiEngineSettings({
  settings,
  onChange,
  onApplyTierPreset,
  onTestConnection,
  isTesting,
  testResult,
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
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-indigo-50/80 via-white to-slate-50 border border-indigo-100 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-600 text-white shadow-xs">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                Active AI Engine
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  knownProvider
                    ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                    : "bg-amber-100 text-amber-800 border-amber-200"
                }`}
              >
                {knownProvider ? "Unified SDK Gateway" : "Action Required"}
              </span>
            </div>
            <p className="text-sm sm:text-base font-extrabold text-slate-900 mt-0.5">
              {knownProvider ? activeProviderMeta.name : `Unsupported (${settings.llm_provider || "none"})`} •{" "}
              <span className="font-mono text-indigo-900">{settings.llm_model || "Not set"}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-3 py-1 text-xs font-bold rounded-lg border ${
              activeModel.isCustomPricing
                ? "bg-slate-100 text-slate-700 border-slate-200"
                : settings.llm_tier === "free" && activeModel.supportsFreeTier
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-indigo-50 text-indigo-700 border-indigo-200"
            }`}
          >
            {activeModel.isCustomPricing
              ? "Custom / Provider-Billed"
              : settings.llm_tier === "free" && activeModel.supportsFreeTier
              ? "Free Tier (Unbilled)"
              : "Paid Pay-As-You-Go"}
          </span>
          <span className="text-xs text-slate-500 font-mono">
            Delay: {settings.llm_request_delay_seconds}s
          </span>
        </div>
      </div>

      {/* 1 & 2. Provider-First Selection */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-5 sm:p-6">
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
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
              3. {activeProviderMeta.keyName}
              {isLocalhostOpenAICompatible && (
                <span className="ml-2 text-[11px] font-semibold normal-case text-emerald-700">
                  (Optional for localhost)
                </span>
              )}
            </label>
            <p className="text-xs text-slate-500 mt-0.5">
              Saved in your Supabase database and used across scoring, tailoring, cover letters, and interview prep.
            </p>
          </div>
          {knownProvider && activeProviderMeta.keyUrl && (
            <a
              href={activeProviderMeta.keyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 shrink-0"
            >
              <span>Get key from {activeProviderMeta.shortName}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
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
              className="w-full pl-9 pr-10 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
            />
            <button
              type="button"
              onClick={() => setShowApiKey(!showApiKey)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
            >
              {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="button"
            disabled={!canTestConnection}
            onClick={onTestConnection}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            {isTesting ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Testing Connection...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Test Live Connection</span>
              </>
            )}
          </button>
        </div>

        {/* Live Test Feedback */}
        {testResult && (
          <div
            className={`p-3.5 rounded-xl text-xs flex items-start gap-2.5 transition-all ${
              testResult.success
                ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
                : "bg-rose-50 text-rose-900 border border-rose-200"
            }`}
          >
            {testResult.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1">
              <p className="font-bold">
                {testResult.success
                  ? `Connection Verified${testResult.latencyMs ? ` (${testResult.latencyMs}ms latency)` : ""}`
                  : "Connection Failed"}
              </p>
              <p className="mt-0.5 opacity-90">{testResult.message || testResult.error}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
