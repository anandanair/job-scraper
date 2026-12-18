"use client";

import React, { useMemo, useState, useEffect } from "react";
import {
  AlertTriangle,
  ChevronDown,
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

  const [showAllModels, setShowAllModels] = useState(false);
  const MODEL_PREVIEW_COUNT = 4;
  const visibleModels = useMemo(() => {
    if (showAllModels || providerModels.length <= MODEL_PREVIEW_COUNT) return providerModels;
    const first = providerModels.slice(0, MODEL_PREVIEW_COUNT);
    // Always keep the chosen model visible.
    if (selectedCuratedModel && !first.some((m) => m.id === selectedCuratedModel.id)) {
      return [...first.slice(0, MODEL_PREVIEW_COUNT - 1), selectedCuratedModel];
    }
    return first;
  }, [providerModels, showAllModels, selectedCuratedModel]);
  const hiddenCount = providerModels.length - visibleModels.length;

  const sectionLabel = "text-sm font-semibold text-foreground";
  const inputClass =
    "block h-10 w-full rounded-xl border border-input bg-card px-3 text-sm font-mono text-foreground placeholder:text-subtle-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30";

  return (
    <div className="space-y-6">
      {/* Legacy / Unsupported Provider Alert */}
      {!knownProvider && provider && (
        <div className="flex items-start gap-2.5 rounded-xl border border-warning-border bg-warning-soft p-3.5 text-xs text-warning-soft-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <div>
            <p className="font-semibold">&ldquo;{provider}&rdquo; isn&apos;t supported anymore</p>
            <p className="mt-0.5">Pick one of the services below and save to turn AI scoring back on.</p>
          </div>
        </div>
      )}

      {/* AI service */}
      <section className="space-y-3">
        <p className={sectionLabel}>AI service</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="AI service">
          {PROVIDER_ORDER.map((pid) => {
            const def = PROVIDER_DEFINITIONS[pid];
            const isSelected = knownProvider && activeProvider === pid;
            return (
              <button
                key={pid}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => handleProviderClick(pid)}
                className={`inline-flex h-10 items-center gap-2 rounded-full border pl-1.5 pr-4 text-sm font-semibold transition-all ${
                  isSelected
                    ? "border-primary bg-primary-soft/60 text-foreground ring-2 ring-primary/20"
                    : "border-border bg-card text-foreground-secondary hover:border-border-strong hover:bg-muted/60"
                }`}
              >
                <span
                  className={`flex size-7 items-center justify-center rounded-full text-[11px] font-bold ${
                    isSelected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  }`}
                  aria-hidden
                >
                  {pid === "openai_compatible" ? <Globe className="size-3.5" /> : def.shortName.charAt(0)}
                </span>
                {pid === "openai_compatible" ? "Other" : def.shortName}
                {pid === "gemini" && (
                  <span className="rounded-full bg-success-soft px-1.5 py-0.5 text-[10px] font-bold text-success-soft-foreground">
                    Free
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">{PROVIDER_BLURBS[activeProvider]}</p>
      </section>

      {/* Model */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className={sectionLabel}>{providerDef.supportsCuratedModels ? "Model" : "Service and model"}</p>
          {providerDef.supportsCuratedModels && (
            <button
              type="button"
              onClick={() => {
                const next = !useCustomModelInput;
                setUseCustomModelInput(next);
                if (!next && providerModels[0]) onSelectModel(providerModels[0]);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              <SlidersHorizontal className="size-3" />
              {useCustomModelInput ? "Pick from the list" : "Use another model ID"}
            </button>
          )}
        </div>

        {providerDef.supportsCuratedModels && !useCustomModelInput ? (
          <div className="overflow-hidden rounded-2xl border border-border/80 bg-card" role="radiogroup" aria-label="Model">
            {visibleModels.map((m, idx) => {
              const isSelected = model === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onSelectModel(m)}
                  className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors ${
                    idx > 0 ? "border-t border-border/70" : ""
                  } ${isSelected ? "bg-primary-soft/40" : "hover:bg-muted/50"}`}
                >
                  <span
                    className={`mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                      isSelected ? "border-primary" : "border-border-strong"
                    }`}
                    aria-hidden
                  >
                    {isSelected && <span className="size-2 rounded-full bg-primary" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{m.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          m.badgeType === "free"
                            ? "bg-success-soft text-success-soft-foreground"
                            : m.badgeType === "budget"
                            ? "bg-blue-soft text-blue-soft-foreground"
                            : "bg-purple-soft text-purple-soft-foreground"
                        }`}
                      >
                        {m.badge}
                      </span>
                    </span>
                    <span
                      className={`mt-0.5 block text-xs text-muted-foreground ${isSelected ? "" : "line-clamp-1"}`}
                    >
                      {m.description}
                    </span>
                    {isSelected && (
                      <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-subtle-foreground animate-card-enter">
                        <span>{formatTokenLimit(m.capabilities.contextWindow)} context</span>
                        {m.capabilities.supportsThinking && <span>Thinks before answering</span>}
                        <span>{m.supportsFreeTier ? "Free or paid" : "Paid only"}</span>
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
            {hiddenCount > 0 || showAllModels ? (
              <button
                type="button"
                onClick={() => setShowAllModels((v) => !v)}
                className="flex w-full items-center justify-center gap-1 border-t border-border/70 px-4 py-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
              >
                <ChevronDown className={`size-3.5 transition-transform ${showAllModels ? "rotate-180" : ""}`} />
                {showAllModels ? "Show fewer" : `Show ${hiddenCount} more`}
              </button>
            ) : null}
          </div>
        ) : providerDef.supportsCuratedModels && useCustomModelInput ? (
          <div className="space-y-2 rounded-2xl border border-border/80 bg-muted/30 p-4">
            <label className="block text-xs font-semibold text-foreground-secondary">{providerDef.name} model ID</label>
            <input
              type="text"
              value={model}
              onChange={(e) => onCustomModelChange(e.target.value)}
              placeholder={providerDef.modelPlaceholder}
              className={inputClass}
            />
            <p className="text-xs text-muted-foreground">Any model ID that {providerDef.name} offers.</p>
          </div>
        ) : (
          /* OpenAI-Compatible Endpoint + Model */
          <div className="space-y-4 rounded-2xl border border-border/80 bg-muted/30 p-4">
            <div className="flex flex-wrap gap-2">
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
                    className={`inline-flex h-8 items-center rounded-full border px-3.5 text-xs font-semibold transition ${
                      isActive
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground-secondary hover:border-border-strong"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground-secondary">Service address</label>
                <input
                  type="url"
                  value={baseUrl || ""}
                  onChange={(e) => onBaseUrlChange(e.target.value)}
                  placeholder="https://openrouter.ai/api/v1"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground-secondary">Model ID</label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => onCustomModelChange(e.target.value)}
                  placeholder={providerDef.modelPlaceholder}
                  className={inputClass}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Works with any OpenAI-style service. Ollama on this computer doesn&apos;t need a key.
            </p>
          </div>
        )}
      </section>

      {/* Plan */}
      {selectedCuratedModel?.supportsFreeTier ? (
        <section className="space-y-3">
          <p className={sectionLabel}>Your plan with {providerDef.shortName}</p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Plan">
            {(
              [
                {
                  id: "free" as LLMTier,
                  icon: ShieldCheck,
                  title: "Free",
                  text: `About ${selectedCuratedModel.freeRpd} AI requests a day`,
                },
                {
                  id: "paid" as LLMTier,
                  icon: Zap,
                  title: "Paid",
                  text: `$${selectedCuratedModel.paidInputCostPerM} in / $${selectedCuratedModel.paidOutputCostPerM} out per 1M tokens`,
                },
              ]
            ).map((opt) => {
              const on = tier === opt.id;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onTierChange(opt.id)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                    on ? "border-primary bg-primary-soft/40 ring-2 ring-primary/15" : "border-border hover:bg-muted/50"
                  }`}
                >
                  <Icon className={`mt-0.5 size-4 shrink-0 ${on ? "text-primary" : "text-muted-foreground"}`} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground">{opt.title}</span>
                    <span className="block text-xs text-muted-foreground">{opt.text}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : selectedCuratedModel ? (
        <p className="flex items-center gap-2 rounded-xl bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground">
          <Lock className="size-3.5 shrink-0" />
          Needs a paid {providerDef.shortName} account · ${selectedCuratedModel.paidInputCostPerM} in / $
          {selectedCuratedModel.paidOutputCostPerM} out per 1M tokens
        </p>
      ) : null}
    </div>
  );
}

/** One plain line under the service pills. */
const PROVIDER_BLURBS: Record<LLMProvider, string> = {
  gemini: "Google's AI. Has a free plan, so it's the easiest place to start.",
  openai: "The company behind ChatGPT. You pay for what you use.",
  anthropic: "The company behind Claude. You pay for what you use.",
  fireworks: "Fast open models at low prices. You pay for what you use.",
  openai_compatible: "OpenRouter, DeepSeek, Together AI, Ollama on this computer, or any other OpenAI-style service.",
};
