"use client";

import React, { useMemo, useState, useEffect } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Zap,
  Lock,
  Globe,
  SlidersHorizontal,
} from "lucide-react";
import type { LLMProvider, LLMTier } from "@/types";
import {
  PROVIDER_ORDER,
  PROVIDER_DEFINITIONS,
  OPENAI_COMPATIBLE_PRESETS,
  ModelDefinition,
  getModelsForProvider,
  isKnownProvider,
  formatTokenLimit,
} from "@/lib/setup/modelCatalog";

interface ProviderModelSelectorProps {
  provider: string;
  model: string;
  baseUrl?: string | null;
  tier: LLMTier;
  onSelectProvider: (provider: LLMProvider, defaultModel: string, defaultBaseUrl?: string) => void;
  onSelectModel: (model: ModelDefinition) => void;
  onCustomModelChange: (modelId: string) => void;
  onBaseUrlChange: (baseUrl: string) => void;
  onTierChange: (tier: LLMTier) => void;
  compactGrid?: boolean;
}

export function isLocalhostEndpointUrl(urlStr?: string | null): boolean {
  if (!urlStr) return false;
  try {
    const parsed = new URL(urlStr.trim());
    const host = parsed.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

export function ProviderModelSelector({
  provider,
  model,
  baseUrl,
  tier,
  onSelectProvider,
  onSelectModel,
  onCustomModelChange,
  onBaseUrlChange,
  onTierChange,
  compactGrid = false,
}: ProviderModelSelectorProps) {
  const knownProvider = isKnownProvider(provider);
  const activeProvider: LLMProvider = knownProvider ? provider : "gemini";
  const providerDef = PROVIDER_DEFINITIONS[activeProvider];

  const providerModels = useMemo(
    () => getModelsForProvider(activeProvider),
    [activeProvider]
  );

  const selectedCuratedModel = useMemo(
    () => providerModels.find((m) => m.id === model) || null,
    [providerModels, model]
  );

  const [useCustomModelInput, setUseCustomModelInput] = useState<boolean>(() => {
    if (!providerDef.supportsCuratedModels) return true;
    return Boolean(model) && !providerModels.some((m) => m.id === model);
  });

  // Sync custom-input toggle if provider or external model state changes
  useEffect(() => {
    if (!providerDef.supportsCuratedModels) {
      setUseCustomModelInput(true);
      return;
    }
    const matchesCurated = providerModels.some((m) => m.id === model);
    if (matchesCurated) {
      setUseCustomModelInput(false);
    } else if (model) {
      setUseCustomModelInput(true);
    }
  }, [activeProvider, providerDef.supportsCuratedModels, providerModels, model]);

  const handleProviderClick = (targetProvider: LLMProvider) => {
    const def = PROVIDER_DEFINITIONS[targetProvider];
    if (targetProvider === "openai_compatible") {
      const defaultPreset = OPENAI_COMPATIBLE_PRESETS[0];
      onSelectProvider(
        targetProvider,
        model && activeProvider === "openai_compatible" ? model : defaultPreset.defaultModel,
        baseUrl || defaultPreset.baseUrl
      );
      setUseCustomModelInput(true);
      return;
    }

    const models = getModelsForProvider(targetProvider);
    const nextModel = models[0]?.id || def.defaultModel;
    setUseCustomModelInput(false);
    onSelectProvider(targetProvider, nextModel, "");
  };

  return (
    <div className="space-y-5">
      {/* Legacy / Unsupported Provider Alert */}
      {!knownProvider && provider && (
        <div className="p-3.5 rounded-xl bg-warning-soft border border-warning/50 text-warning-soft-foreground text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              Unsupported or Legacy Provider Detected (&ldquo;{provider}&rdquo;)
            </p>
            <p className="mt-0.5 text-warning-soft-foreground">
              Please select one of the supported providers below and save your settings to reactivate AI scoring and tailoring.
            </p>
          </div>
        </div>
      )}

      {/* Step 1: Choose Provider */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="block text-xs font-bold text-foreground-secondary uppercase tracking-wider">
            1. Select AI Provider
          </label>
          <span className="text-[11px] text-muted-foreground">
            Official SDKs &amp; Direct Endpoints
          </span>
        </div>

        <div
          className={`grid gap-2.5 ${
            compactGrid
              ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
              : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-5"
          }`}
        >
          {PROVIDER_ORDER.map((pid) => {
            const def = PROVIDER_DEFINITIONS[pid];
            const isSelected = knownProvider && activeProvider === pid;
            return (
              <button
                key={pid}
                type="button"
                onClick={() => handleProviderClick(pid)}
                className={`p-3 rounded-xl border text-left transition flex flex-col justify-between ${
                  isSelected
                    ? "border-primary bg-primary-soft/60 ring-2 ring-primary/20 shadow-xs"
                    : "border-border hover:border-border-strong bg-card hover:bg-muted/60"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-xs font-extrabold text-foreground">{def.shortName}</span>
                    {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />}
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-snug line-clamp-2">
                    {def.tagline}
                  </p>
                </div>
                <div className="mt-2.5 pt-2 border-t border-border flex items-center justify-between gap-1">
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      pid === "gemini"
                        ? "bg-success-soft text-success-soft-foreground"
                        : pid === "openai_compatible"
                        ? "bg-surface-raised text-foreground-secondary"
                        : "bg-primary-soft text-primary-soft-foreground"
                    }`}
                  >
                    {def.tierHighlight}
                  </span>
                  <span className="text-[10px] font-mono text-subtle-foreground truncate">{def.sdkBadge}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Select Model (or Endpoint + Model for OpenAI-Compatible) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label className="block text-xs font-bold text-foreground-secondary uppercase tracking-wider">
            2. {providerDef.supportsCuratedModels ? `Choose ${providerDef.name} Model` : "Configure Endpoint & Model"}
          </label>
          {providerDef.supportsCuratedModels && (
            <button
              type="button"
              onClick={() => {
                const next = !useCustomModelInput;
                setUseCustomModelInput(next);
                if (!next && providerModels[0]) {
                  onSelectModel(providerModels[0]);
                }
              }}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:text-primary-soft-foreground"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>{useCustomModelInput ? "Pick from curated models" : "Enter custom model ID"}</span>
            </button>
          )}
        </div>

        {providerDef.supportsCuratedModels && !useCustomModelInput ? (
          <div
            className={`grid gap-3 ${
              compactGrid
                ? "grid-cols-1 sm:grid-cols-2 max-h-[340px] overflow-y-auto pr-1"
                : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
            }`}
          >
            {providerModels.map((m) => {
              const isSelected = model === m.id;
              return (
                <div
                  key={m.id}
                  onClick={() => onSelectModel(m)}
                  className={`p-3.5 rounded-xl border text-left cursor-pointer transition flex flex-col justify-between ${
                    isSelected
                      ? "border-primary bg-primary-soft/50 ring-2 ring-primary/20 shadow-xs"
                      : "border-border hover:border-border-strong bg-card hover:bg-muted/50"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1.5 mb-1.5">
                      <span className="text-[10px] font-mono text-muted-foreground truncate">
                        {m.id.replace(/^accounts\/fireworks\/models\//, "")}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                          m.badgeType === "free"
                            ? "bg-success-soft text-success-soft-foreground border-success-border"
                            : m.badgeType === "budget"
                            ? "bg-blue-soft text-blue-soft-foreground border-blue-border"
                            : "bg-purple-soft text-purple-soft-foreground border-purple-border"
                        }`}
                      >
                        {m.badge}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-foreground">{m.name}</h4>
                      {isSelected && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />}
                    </div>

                    <p className="text-xs text-muted-foreground mt-1 leading-snug line-clamp-2">
                      {m.description}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-raised text-muted-foreground border border-border">
                        {formatTokenLimit(m.capabilities.contextWindow)} ctx •{" "}
                        {formatTokenLimit(m.capabilities.maxOutputTokens)} out
                      </span>
                      {m.capabilities.supportsThinking && (
                        <span
                          title={
                            m.capabilities.supportedEfforts?.length
                              ? `Efforts: ${m.capabilities.supportedEfforts.join(", ")}`
                              : "Thinking supported"
                          }
                          className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-soft text-violet-soft-foreground border border-violet-border"
                        >
                          Thinking
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground gap-2">
                    <span className="font-mono truncate">{m.rateLimitNote}</span>
                    <span className="font-semibold text-subtle-foreground shrink-0">
                      {m.supportsFreeTier ? "Free / Paid" : "Paid"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : providerDef.supportsCuratedModels && useCustomModelInput ? (
          <div className="p-4 bg-muted border border-border rounded-xl space-y-2.5">
            <label className="block text-xs font-bold text-foreground-secondary">
              Custom {providerDef.name} Model ID
            </label>
            <input
              type="text"
              value={model}
              onChange={(e) => onCustomModelChange(e.target.value)}
              placeholder={providerDef.modelPlaceholder}
              className="block w-full px-3 py-2 bg-card border border-border-strong rounded-lg text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <p className="text-[11px] text-muted-foreground">
              Enter any valid model ID supported by {providerDef.name} (routed directly via{" "}
              <code className="bg-border px-1 py-0.5 rounded text-foreground-secondary">{providerDef.sdkBadge}</code>).
            </p>
          </div>
        ) : (
          /* OpenAI-Compatible Endpoint + Model */
          <div className="p-4 bg-muted border border-border rounded-xl space-y-4">
            <div>
              <span className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-2">
                Quick Presets
              </span>
              <div className="flex flex-wrap gap-1.5">
                {OPENAI_COMPATIBLE_PRESETS.map((preset) => {
                  const isActive = (baseUrl || "").replace(/\/+$/, "") === preset.baseUrl;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onBaseUrlChange(preset.baseUrl);
                        if (!model || OPENAI_COMPATIBLE_PRESETS.some((p) => p.defaultModel === model)) {
                          onCustomModelChange(preset.defaultModel);
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition inline-flex items-center gap-1.5 ${
                        isActive
                          ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                          : "bg-card text-foreground-secondary border-border-strong hover:border-primary/50"
                      }`}
                    >
                      <Globe className="w-3 h-3" />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-foreground-secondary mb-1">
                  Endpoint Base URL
                </label>
                <input
                  type="url"
                  value={baseUrl || ""}
                  onChange={(e) => onBaseUrlChange(e.target.value)}
                  placeholder="https://openrouter.ai/api/v1"
                  className="block w-full px-3 py-2 bg-card border border-border-strong rounded-lg text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground-secondary mb-1">
                  Model Identifier
                </label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => onCustomModelChange(e.target.value)}
                  placeholder={providerDef.modelPlaceholder}
                  className="block w-full px-3 py-2 bg-card border border-border-strong rounded-lg text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Calls <code className="bg-border px-1 py-0.5 rounded text-foreground-secondary">chat.completions.create</code> via the official{" "}
              <code className="bg-border px-1 py-0.5 rounded text-foreground-secondary">openai</code> SDK. Localhost servers (e.g. Ollama) do not require an API key.
            </p>
          </div>
        )}
      </div>

      {/* Step 3: Billing Tier Switcher (when selected curated model supports Free Tier) */}
      {selectedCuratedModel?.supportsFreeTier ? (
        <div className="bg-card border border-border rounded-xl p-4 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-foreground-secondary">
              Project Tier for {selectedCuratedModel.name}
            </span>
            <span className="text-[11px] text-muted-foreground font-medium">
              {tier === "free" ? "Default Unbilled AI Studio Project" : "Paid Cloud Project"}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onTierChange("free")}
              className={`p-3 rounded-lg border text-left transition flex items-center justify-between ${
                tier === "free"
                  ? "border-success bg-success-soft/70 text-success-soft-foreground ring-1 ring-success"
                  : "border-border hover:border-border-strong bg-card text-muted-foreground"
              }`}
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-success shrink-0" />
                <div>
                  <span className="text-xs font-bold block">Free Tier (Unbilled)</span>
                  <span className="text-[10px] text-muted-foreground block">
                    ~{selectedCuratedModel.freeRpd} RPD • 100% Free
                  </span>
                </div>
              </div>
              {tier === "free" && <CheckCircle2 className="w-4 h-4 text-success shrink-0" />}
            </button>

            <button
              type="button"
              onClick={() => onTierChange("paid")}
              className={`p-3 rounded-lg border text-left transition flex items-center justify-between ${
                tier === "paid"
                  ? "border-primary bg-primary-soft/70 text-primary-soft-foreground ring-1 ring-primary"
                  : "border-border hover:border-border-strong bg-card text-muted-foreground"
              }`}
            >
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-primary shrink-0" />
                <div>
                  <span className="text-xs font-bold block">Paid Tier (Pay-As-You-Go)</span>
                  <span className="text-[10px] text-muted-foreground block">
                    ${selectedCuratedModel.paidInputCostPerM} in / ${selectedCuratedModel.paidOutputCostPerM} out MTok
                  </span>
                </div>
              </div>
              {tier === "paid" && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />}
            </button>
          </div>
        </div>
      ) : selectedCuratedModel ? (
        <div className="bg-muted border border-border rounded-xl p-3 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-muted-foreground shrink-0" />
            <div>
              <span className="font-bold text-foreground-secondary block">
                Pay-As-You-Go Only for {selectedCuratedModel.name}
              </span>
              <span className="text-[11px] text-muted-foreground">
                Billed at ${selectedCuratedModel.paidInputCostPerM} input / ${selectedCuratedModel.paidOutputCostPerM} output per million tokens.
              </span>
            </div>
          </div>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-border text-foreground-secondary shrink-0">
            Paid Only
          </span>
        </div>
      ) : null}
    </div>
  );
}
