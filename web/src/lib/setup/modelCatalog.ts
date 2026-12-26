import type { LLMProvider } from "@/types";

export type ThinkingStyle = "level" | "budget" | "adaptive" | "reasoning_effort";
export type ReasoningEffortLevel =
  | "none"
  | "minimal"
  | "low"
  | "medium"
  | "high"
  | "xhigh"
  | "max";

export interface ModelCapabilities {
  contextWindow: number;
  maxOutputTokens: number;
  supportsThinking: boolean;
  /** False when the API rejects explicitly disabling thinking (thinking is always on; lower effort instead). */
  canDisableThinking?: boolean;
  thinkingStyle?: ThinkingStyle;
  supportedEfforts?: readonly ReasoningEffortLevel[];
  supportsTemperature: boolean;
  supportsJsonMode: boolean;
  supportsJsonSchema: boolean;
}

export interface BaseUrlPreset {
  id: string;
  label: string;
  baseUrl: string;
  defaultModel: string;
  placeholderKey: string;
  isLocal?: boolean;
}

export interface ProviderDefinition {
  id: LLMProvider;
  name: string;
  shortName: string;
  tagline: string;
  sdkBadge: string;
  tierHighlight: string;
  keyUrl: string;
  keyName: string;
  keyPlaceholder: string;
  /** Plain how-to-get-a-key steps shown next to the key field in setup. */
  keySteps: string[];
  supportsCuratedModels: boolean;
  requiresBaseUrl: boolean;
  defaultModel: string;
  modelPlaceholder: string;
  baseUrlPresets?: BaseUrlPreset[];
}

export interface ModelDefinition {
  id: string;
  name: string;
  provider: LLMProvider;
  providerName: string;
  category: "free" | "budget" | "flagship";
  tier: "free" | "paid";
  supportsFreeTier: boolean;
  isCustomPricing?: boolean;
  freeRpm?: number;
  freeRpd?: number;
  paidInputCostPerM: number; // in USD per million tokens
  paidOutputCostPerM: number; // in USD per million tokens
  badge: string;
  badgeType: "free" | "budget" | "flagship";
  description: string;
  rateLimitNote: string;
  keyUrl: string;
  keyName: string;
  keyPlaceholder: string;
  recommendedFreeRpm: number;
  recommendedFreeDelaySeconds: number;
  recommendedPaidDelaySeconds: number;
  capabilities: ModelCapabilities;
}

export const PROVIDER_ORDER: readonly LLMProvider[] = [
  "gemini",
  "openai",
  "anthropic",
  "fireworks",
  "openai_compatible",
] as const;

export const OPENAI_COMPATIBLE_PRESETS: readonly BaseUrlPreset[] = [
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "deepseek/deepseek-chat",
    placeholderKey: "sk-or-v1-...",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    placeholderKey: "sk-...",
  },
  {
    id: "together",
    label: "Together AI",
    baseUrl: "https://api.together.xyz/v1",
    defaultModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
    placeholderKey: "...",
  },
  {
    id: "ollama",
    label: "Ollama (Local)",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "qwen2.5:14b",
    placeholderKey: "Optional for localhost",
    isLocal: true,
  },
] as const;

export const PROVIDER_DEFINITIONS: Record<LLMProvider, ProviderDefinition> = {
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    shortName: "Gemini",
    tagline: "Free AI Studio tier & Gemini 3.8 / 4 reasoning models.",
    sdkBadge: "@google/genai",
    tierHighlight: "Free & Paid",
    keyUrl: "https://aistudio.google.com/app/apikey",
    keyName: "Google AI Studio API Key",
    keyPlaceholder: "AIzaSy...",
    keySteps: [
      "Open Google AI Studio and sign in with your Google account.",
      "Click “Create API key”.",
      "Copy the key and paste it below. We test it right away.",
    ],
    supportsCuratedModels: true,
    requiresBaseUrl: false,
    defaultModel: "gemini-3.8-flash",
    modelPlaceholder: "e.g. gemini-3.8-flash or gemini-4-hydrogen",
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    shortName: "OpenAI",
    tagline: "GPT-6 series via OpenAI's modern Responses API.",
    sdkBadge: "openai (Responses API)",
    tierHighlight: "Pay-As-You-Go",
    keyUrl: "https://platform.openai.com/api-keys",
    keyName: "OpenAI API Key",
    keyPlaceholder: "sk-proj-...",
    keySteps: [
      "Open the OpenAI API keys page and sign in.",
      "Click “Create new secret key”.",
      "Copy it and paste it below. OpenAI needs some prepaid credit on your account.",
    ],
    supportsCuratedModels: true,
    requiresBaseUrl: false,
    defaultModel: "gpt-6-luna",
    modelPlaceholder: "e.g. gpt-6-luna or gpt-6.2-sol",
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic",
    shortName: "Anthropic",
    tagline: "Claude 5.5 models with native structured JSON outputs.",
    sdkBadge: "@anthropic-ai/sdk",
    tierHighlight: "Pay-As-You-Go",
    keyUrl: "https://console.anthropic.com/settings/keys",
    keyName: "Anthropic API Key",
    keyPlaceholder: "sk-ant-...",
    keySteps: [
      "Open the Anthropic Console and sign in.",
      "Go to API keys and click “Create Key”.",
      "Copy it and paste it below. Anthropic needs some prepaid credit on your account.",
    ],
    supportsCuratedModels: true,
    requiresBaseUrl: false,
    defaultModel: "claude-haiku-5-5",
    modelPlaceholder: "e.g. claude-haiku-5-5 or claude-sonnet-5-5",
  },
  fireworks: {
    id: "fireworks",
    name: "Fireworks AI",
    shortName: "Fireworks",
    tagline: "High-speed serverless open weights (DeepSeek, GLM, Qwen, Kimi).",
    sdkBadge: "openai (Fireworks)",
    tierHighlight: "Pay-As-You-Go",
    keyUrl: "https://fireworks.ai/api-keys",
    keyName: "Fireworks AI API Key",
    keyPlaceholder: "fw_...",
    keySteps: [
      "Open Fireworks AI and sign in.",
      "Go to API keys and create a new key.",
      "Copy it and paste it below.",
    ],
    supportsCuratedModels: true,
    requiresBaseUrl: false,
    defaultModel: "accounts/fireworks/models/deepseek-v4p1-flash-1214",
    modelPlaceholder: "e.g. accounts/fireworks/models/deepseek-v4p1-flash-1214",
  },
  openai_compatible: {
    id: "openai_compatible",
    name: "OpenAI-Compatible",
    shortName: "OpenAI-Compatible",
    tagline: "OpenRouter, DeepSeek, Together AI, Ollama, or any custom v1 endpoint.",
    sdkBadge: "openai (Custom URL)",
    tierHighlight: "Custom / Local",
    keyUrl: "",
    keyName: "Endpoint API Key",
    keyPlaceholder: "sk-... (optional for localhost)",
    keySteps: [
      "Pick your service above, or type its address.",
      "Create a key on that service’s website. Local servers like Ollama don’t need one.",
      "Paste it below. We test it right away.",
    ],
    supportsCuratedModels: false,
    requiresBaseUrl: true,
    defaultModel: "",
    modelPlaceholder: "e.g. deepseek/deepseek-chat or qwen2.5:14b",
    baseUrlPresets: [...OPENAI_COMPATIBLE_PRESETS],
  },
};

export const CURATED_MODELS: ModelDefinition[] = [
  // Google Gemini
  {
    id: "gemini-3.8-flash",
    name: "Gemini 3.8 Flash",
    provider: "gemini",
    providerName: "Google Gemini",
    category: "free",
    tier: "free",
    supportsFreeTier: true,
    freeRpm: 5,
    freeRpd: 20,
    paidInputCostPerM: 0.75,
    paidOutputCostPerM: 3.75,
    badge: "Recommended Flash",
    badgeType: "free",
    description: "Google's balanced Flash model with 1M context. Unbilled free tier capped at ~20 RPD.",
    rateLimitNote: "Free: 5 RPM / 20 RPD • Paid: $0.75 / $3.75 MTok ($1.50 / $7.50 from Jan 1, 2027)",
    keyUrl: "https://aistudio.google.com/app/apikey",
    keyName: "Google AI Studio API Key",
    keyPlaceholder: "AIzaSy...",
    recommendedFreeRpm: 4,
    recommendedFreeDelaySeconds: 15,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_048_576,
      maxOutputTokens: 65_536,
      supportsThinking: true,
      thinkingStyle: "level",
      // No "minimal" on 3.8 Flash: the API rejects it (Gemini thinking docs, Dec 2026).
      supportedEfforts: ["low", "medium", "high"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "gemini-3.6-flash",
    name: "Gemini 3.6 Flash",
    provider: "gemini",
    providerName: "Google Gemini",
    category: "free",
    tier: "free",
    supportsFreeTier: true,
    freeRpm: 5,
    freeRpd: 50,
    paidInputCostPerM: 0.75,
    paidOutputCostPerM: 3.75,
    badge: "Stable Flash",
    badgeType: "free",
    description: "Reliable Flash workhorse for fast ATS scoring and structured extraction.",
    rateLimitNote: "Free: 5 RPM • Paid: $0.75 / $3.75 MTok ($1.50 / $7.50 from Jan 1, 2027)",
    keyUrl: "https://aistudio.google.com/app/apikey",
    keyName: "Google AI Studio API Key",
    keyPlaceholder: "AIzaSy...",
    recommendedFreeRpm: 4,
    recommendedFreeDelaySeconds: 15,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_048_576,
      maxOutputTokens: 65_536,
      supportsThinking: true,
      thinkingStyle: "level",
      supportedEfforts: ["minimal", "low", "medium", "high"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash-Lite",
    provider: "gemini",
    providerName: "Google Gemini",
    category: "free",
    tier: "free",
    supportsFreeTier: true,
    freeRpm: 15,
    freeRpd: 500,
    paidInputCostPerM: 0.3,
    paidOutputCostPerM: 2.5,
    badge: "High Free Quota (500 RPD)",
    badgeType: "free",
    description: "Ultra-fast, budget-optimized model offering up to 500 RPD on the free tier.",
    rateLimitNote: "Free: 15 RPM / 500 RPD • Paid: $0.30 / $2.50 MTok",
    keyUrl: "https://aistudio.google.com/app/apikey",
    keyName: "Google AI Studio API Key",
    keyPlaceholder: "AIzaSy...",
    recommendedFreeRpm: 12,
    recommendedFreeDelaySeconds: 6,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_048_576,
      maxOutputTokens: 65_536,
      supportsThinking: true,
      thinkingStyle: "level",
      supportedEfforts: ["minimal", "low", "medium", "high"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen",
    provider: "gemini",
    providerName: "Google Gemini",
    category: "budget",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 1.5,
    paidOutputCostPerM: 7.5,
    badge: "Gen-4 Fast",
    badgeType: "budget",
    description: "Fast Gemini 4 execution tier with shared 1M unified context and thinking levels.",
    rateLimitNote: "Paid: $1.50 / $7.50 per MTok",
    keyUrl: "https://aistudio.google.com/app/apikey",
    keyName: "Google AI Studio API Key",
    keyPlaceholder: "AIzaSy...",
    recommendedFreeRpm: 10,
    recommendedFreeDelaySeconds: 6,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_048_576,
      maxOutputTokens: 65_536,
      supportsThinking: true,
      thinkingStyle: "level",
      supportedEfforts: ["low", "medium", "high", "xhigh"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "gemini-4-neon",
    name: "Gemini 4 Neon",
    provider: "gemini",
    providerName: "Google Gemini",
    category: "flagship",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 3.0,
    paidOutputCostPerM: 15.0,
    badge: "Reasoning & Coding",
    badgeType: "flagship",
    description: "High-tier Gemini 4 intelligence for nuanced candidate and company intelligence analysis.",
    rateLimitNote: "Paid: $3.00 / $15.00 per MTok",
    keyUrl: "https://aistudio.google.com/app/apikey",
    keyName: "Google AI Studio API Key",
    keyPlaceholder: "AIzaSy...",
    recommendedFreeRpm: 10,
    recommendedFreeDelaySeconds: 6,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_048_576,
      maxOutputTokens: 65_536,
      supportsThinking: true,
      thinkingStyle: "level",
      supportedEfforts: ["low", "medium", "high", "xhigh"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "gemini-4-carbon",
    name: "Gemini 4 Carbon",
    provider: "gemini",
    providerName: "Google Gemini",
    category: "flagship",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 4.0,
    paidOutputCostPerM: 20.0,
    badge: "Deep Reasoning Flagship",
    badgeType: "flagship",
    description: "Google's deepest Gemini 4 reasoning model; replaces Gemini 4 Argon (Requires Paid Billing Project).",
    rateLimitNote: "Paid Only: $4.00 / $20.00 per MTok",
    keyUrl: "https://aistudio.google.com/app/apikey",
    keyName: "Google Cloud / AI Studio API Key",
    keyPlaceholder: "AIzaSy...",
    recommendedFreeRpm: 10,
    recommendedFreeDelaySeconds: 6,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_048_576,
      // Non-streaming generateContent on Carbon caps output at 32K (Neon/Hydrogen: 64K).
      maxOutputTokens: 32_768,
      supportsThinking: true,
      thinkingStyle: "level",
      // Carbon tops out at "high" (no "xhigh"; no "minimal").
      supportedEfforts: ["low", "medium", "high"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },

  // OpenAI (Responses API)
  {
    id: "gpt-6-luna",
    name: "GPT-6 Luna",
    provider: "openai",
    providerName: "OpenAI",
    category: "budget",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 0.1,
    paidOutputCostPerM: 0.5,
    badge: "Best Value",
    badgeType: "budget",
    description: "High-volume OpenAI workhorse engineered for fast, low-cost JSON scoring and triage.",
    rateLimitNote: "Pay-As-You-Go ($0.10 / $0.50 per MTok)",
    keyUrl: "https://platform.openai.com/api-keys",
    keyName: "OpenAI API Key",
    keyPlaceholder: "sk-proj-...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_050_000,
      maxOutputTokens: 128_000,
      supportsThinking: true,
      thinkingStyle: "reasoning_effort",
      supportedEfforts: ["none", "minimal", "low", "medium"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "gpt-6.1-terra",
    name: "GPT-6.1 Terra",
    provider: "openai",
    providerName: "OpenAI",
    category: "budget",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 1.0,
    paidOutputCostPerM: 5.0,
    badge: "Fast & Balanced",
    badgeType: "budget",
    description: "Natural writing quality for resume tailoring, cover letters, and interview prep.",
    rateLimitNote: "Pay-As-You-Go ($1.00 / $5.00 per MTok)",
    keyUrl: "https://platform.openai.com/api-keys",
    keyName: "OpenAI API Key",
    keyPlaceholder: "sk-proj-...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_050_000,
      maxOutputTokens: 128_000,
      supportsThinking: true,
      thinkingStyle: "reasoning_effort",
      supportedEfforts: ["none", "low", "medium", "high"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "gpt-6.2-sol",
    name: "GPT-6.2 Sol",
    provider: "openai",
    providerName: "OpenAI",
    category: "flagship",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 2.0,
    paidOutputCostPerM: 10.0,
    badge: "Mid-Tier Flagship",
    badgeType: "flagship",
    description: "Balanced frontier intelligence across scoring, dossier synthesis, and tailoring.",
    rateLimitNote: "Pay-As-You-Go ($2.00 / $10.00 per MTok)",
    keyUrl: "https://platform.openai.com/api-keys",
    keyName: "OpenAI API Key",
    keyPlaceholder: "sk-proj-...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_050_000,
      maxOutputTokens: 128_000,
      supportsThinking: true,
      thinkingStyle: "reasoning_effort",
      supportedEfforts: ["none", "low", "medium", "high", "max"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "gpt-6.3-astra",
    name: "GPT-6.3 Astra",
    provider: "openai",
    providerName: "OpenAI",
    category: "flagship",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 8.0,
    paidOutputCostPerM: 40.0,
    badge: "Maximum Reasoning",
    badgeType: "flagship",
    description: "OpenAI's top reasoning model for maximum precision on complex executive roles.",
    rateLimitNote: "Pay-As-You-Go ($8.00 / $40.00 per MTok)",
    keyUrl: "https://platform.openai.com/api-keys",
    keyName: "OpenAI API Key",
    keyPlaceholder: "sk-proj-...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_050_000,
      maxOutputTokens: 128_000,
      supportsThinking: true,
      thinkingStyle: "reasoning_effort",
      supportedEfforts: ["none", "low", "medium", "high", "xhigh", "max"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },

  // Anthropic
  {
    id: "claude-haiku-5-5",
    name: "Claude Haiku 5.5",
    provider: "anthropic",
    providerName: "Anthropic",
    category: "budget",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 0.1,
    paidOutputCostPerM: 0.5,
    badge: "Ultra Economical",
    badgeType: "budget",
    description: "Fastest Claude 5.5 model with adaptive thinking and crisp tone at low cost.",
    rateLimitNote: "Pay-As-You-Go ($0.10 / $0.50 per MTok)",
    keyUrl: "https://console.anthropic.com/settings/keys",
    keyName: "Anthropic API Key",
    keyPlaceholder: "sk-ant-...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_000_000,
      maxOutputTokens: 128_000,
      supportsThinking: true,
      thinkingStyle: "adaptive",
      supportedEfforts: ["low", "medium", "high", "xhigh", "max"],
      supportsTemperature: false,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "claude-sonnet-5-5",
    name: "Claude Sonnet 5.5",
    provider: "anthropic",
    providerName: "Anthropic",
    category: "flagship",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 2.0,
    paidOutputCostPerM: 10.0,
    badge: "Premier Tailoring",
    badgeType: "flagship",
    description: "Nuanced, human-sounding prose ideal for resume tailoring, cover letters, and outreach.",
    rateLimitNote: "Pay-As-You-Go ($2.00 / $10.00 per MTok)",
    keyUrl: "https://console.anthropic.com/settings/keys",
    keyName: "Anthropic API Key",
    keyPlaceholder: "sk-ant-...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_000_000,
      maxOutputTokens: 128_000,
      supportsThinking: true,
      canDisableThinking: false,
      thinkingStyle: "adaptive",
      supportedEfforts: ["low", "medium", "high", "xhigh", "max"],
      supportsTemperature: false,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "claude-opus-5-5",
    name: "Claude Opus 5.5",
    provider: "anthropic",
    providerName: "Anthropic",
    category: "flagship",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 4.0,
    paidOutputCostPerM: 20.0,
    badge: "Top Intelligence",
    badgeType: "flagship",
    description: "Anthropic's high-capability reasoning model for deep career strategy and complex dossiers.",
    rateLimitNote: "Pay-As-You-Go ($4.00 / $20.00 per MTok)",
    keyUrl: "https://console.anthropic.com/settings/keys",
    keyName: "Anthropic API Key",
    keyPlaceholder: "sk-ant-...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_000_000,
      maxOutputTokens: 128_000,
      supportsThinking: true,
      canDisableThinking: false,
      thinkingStyle: "adaptive",
      supportedEfforts: ["low", "medium", "high", "xhigh", "max"],
      supportsTemperature: false,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "claude-fable-5-2",
    name: "Claude Fable 5.2",
    provider: "anthropic",
    providerName: "Anthropic",
    category: "flagship",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 8.0,
    paidOutputCostPerM: 40.0,
    badge: "Most Capable",
    badgeType: "flagship",
    description: "Anthropic's most capable model for the hardest reasoning; thinking is always on and turns can run long.",
    rateLimitNote: "Pay-As-You-Go ($8.00 / $40.00 per MTok)",
    keyUrl: "https://console.anthropic.com/settings/keys",
    keyName: "Anthropic API Key",
    keyPlaceholder: "sk-ant-...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_000_000,
      maxOutputTokens: 128_000,
      supportsThinking: true,
      canDisableThinking: false,
      thinkingStyle: "adaptive",
      supportedEfforts: ["low", "medium", "high", "xhigh", "max"],
      supportsTemperature: false,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },

  // Fireworks AI
  {
    id: "accounts/fireworks/models/deepseek-v4p1-flash-1214",
    name: "DeepSeek V4.1 Flash 1214",
    provider: "fireworks",
    providerName: "Fireworks AI",
    category: "budget",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 0.15,
    paidOutputCostPerM: 0.6,
    badge: "Newest Release",
    badgeType: "budget",
    description: "December 2026 refresh of DeepSeek V4.1 Flash: stronger reasoning at half the original token price.",
    rateLimitNote: "Pay-As-You-Go ($0.15 / $0.60 per MTok)",
    keyUrl: "https://fireworks.ai/api-keys",
    keyName: "Fireworks AI API Key",
    keyPlaceholder: "fw_...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_040_000,
      maxOutputTokens: 384_000,
      supportsThinking: true,
      thinkingStyle: "reasoning_effort",
      supportedEfforts: ["none", "low", "high", "max"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "accounts/fireworks/models/glm-5p3-flash",
    name: "GLM-5.3 Flash",
    provider: "fireworks",
    providerName: "Fireworks AI",
    category: "budget",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 0.15,
    paidOutputCostPerM: 0.5,
    badge: "Ultra-Low Cost",
    badgeType: "budget",
    description: "High-speed serverless open-weights inference at rock-bottom token pricing.",
    rateLimitNote: "Pay-As-You-Go ($0.15 / $0.50 per MTok)",
    keyUrl: "https://fireworks.ai/api-keys",
    keyName: "Fireworks AI API Key",
    keyPlaceholder: "fw_...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_048_576,
      maxOutputTokens: 131_072,
      supportsThinking: true,
      thinkingStyle: "reasoning_effort",
      supportedEfforts: ["low", "high", "max"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "accounts/fireworks/models/glm-5p3",
    name: "GLM-5.3",
    provider: "fireworks",
    providerName: "Fireworks AI",
    category: "flagship",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 1.4,
    paidOutputCostPerM: 4.4,
    badge: "Balanced Open-Weights",
    badgeType: "flagship",
    description: "Full-size GLM-5.3 reasoning and writing on Fireworks serverless endpoints.",
    rateLimitNote: "Pay-As-You-Go ($1.40 / $4.40 per MTok)",
    keyUrl: "https://fireworks.ai/api-keys",
    keyName: "Fireworks AI API Key",
    keyPlaceholder: "fw_...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_048_576,
      maxOutputTokens: 262_144,
      supportsThinking: true,
      thinkingStyle: "reasoning_effort",
      supportedEfforts: ["low", "high", "max"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "accounts/fireworks/models/qwen3p8-max",
    name: "Qwen 3.8 Max",
    provider: "fireworks",
    providerName: "Fireworks AI",
    category: "flagship",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 2.0,
    paidOutputCostPerM: 6.0,
    badge: "High Capability",
    badgeType: "flagship",
    description: "Alibaba Qwen 3.8 Max serverless deployment with hybrid thinking and JSON adherence.",
    rateLimitNote: "Pay-As-You-Go ($2.00 / $6.00 per MTok)",
    keyUrl: "https://fireworks.ai/api-keys",
    keyName: "Fireworks AI API Key",
    keyPlaceholder: "fw_...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 262_144,
      maxOutputTokens: 131_072,
      supportsThinking: true,
      thinkingStyle: "reasoning_effort",
      supportedEfforts: ["none", "low", "medium", "high", "xhigh", "max"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
  {
    id: "accounts/fireworks/models/kimi-k3p1-pro",
    name: "Kimi K3.1 Pro",
    provider: "fireworks",
    providerName: "Fireworks AI",
    category: "flagship",
    tier: "paid",
    supportsFreeTier: false,
    paidInputCostPerM: 2.0,
    paidOutputCostPerM: 10.0,
    badge: "Long-Context Flagship",
    badgeType: "flagship",
    description: "Moonshot Kimi K3.1 Pro for long job descriptions and comprehensive career vaults.",
    rateLimitNote: "Pay-As-You-Go ($2.00 / $10.00 per MTok)",
    keyUrl: "https://fireworks.ai/api-keys",
    keyName: "Fireworks AI API Key",
    keyPlaceholder: "fw_...",
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: {
      contextWindow: 1_048_576,
      maxOutputTokens: 1_048_576,
      supportsThinking: true,
      thinkingStyle: "reasoning_effort",
      supportedEfforts: ["none", "low", "high", "max"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    },
  },
];

export function isKnownProvider(provider: string | null | undefined): provider is LLMProvider {
  if (!provider) return false;
  return Object.prototype.hasOwnProperty.call(PROVIDER_DEFINITIONS, provider);
}

export function getModelsForProvider(provider: LLMProvider): ModelDefinition[] {
  return CURATED_MODELS.filter((m) => m.provider === provider);
}

export function formatTokenLimit(tokens: number): string {
  if (tokens >= 1_000_000) {
    return `${Math.round(tokens / 100_000) / 10}M`.replace(/\.0M$/, "M");
  }
  return `${Math.round(tokens / 1024)}K`;
}

function getDefaultCapabilitiesForProvider(provider: LLMProvider): ModelCapabilities {
  if (provider === "anthropic") {
    return {
      contextWindow: 200_000,
      maxOutputTokens: 64_000,
      supportsThinking: true,
      thinkingStyle: "adaptive",
      supportedEfforts: ["low", "medium", "high", "xhigh", "max"],
      supportsTemperature: false,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    };
  }
  if (provider === "gemini") {
    return {
      contextWindow: 1_048_576,
      maxOutputTokens: 65_536,
      supportsThinking: true,
      thinkingStyle: "level",
      // Unknown Gemini model: only the levels every current text model accepts.
      supportedEfforts: ["low", "medium", "high"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    };
  }
  if (provider === "openai") {
    return {
      contextWindow: 128_000,
      maxOutputTokens: 32_768,
      supportsThinking: true,
      thinkingStyle: "reasoning_effort",
      supportedEfforts: ["none", "minimal", "low", "medium", "high", "max"],
      supportsTemperature: true,
      supportsJsonMode: true,
      supportsJsonSchema: true,
    };
  }
  return {
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    supportsThinking: false,
    thinkingStyle: "reasoning_effort",
    supportedEfforts: ["none", "low", "medium", "high"],
    supportsTemperature: true,
    supportsJsonMode: true,
    supportsJsonSchema: false,
  };
}

/**
 * Retired model IDs and the model each one is transparently routed to.
 * Keys are full provider-qualified IDs (Fireworks short names are expanded first).
 */
export const RETIRED_MODEL_ALIASES: Readonly<Record<string, string>> = {
  "accounts/fireworks/models/deepseek-v4p1-flash": "accounts/fireworks/models/deepseek-v4p1-flash-1214",
  "accounts/fireworks/models/deepseek-v4p1-flash-1017": "accounts/fireworks/models/deepseek-v4p1-flash-1214",
};

/**
 * Maps a saved/entered model ID to the ID that should actually be used:
 * expands Fireworks short names and re-routes retired models to their replacement.
 */
export function canonicalModelId(
  provider: string | null | undefined,
  modelId: string | null | undefined
): string {
  const cleanId = (modelId || "").trim();
  const qualified =
    provider === "fireworks" && cleanId && !cleanId.includes("/")
      ? `accounts/fireworks/models/${cleanId}`
      : cleanId;
  if (provider === "fireworks" && Object.prototype.hasOwnProperty.call(RETIRED_MODEL_ALIASES, qualified)) {
    return RETIRED_MODEL_ALIASES[qualified];
  }
  return cleanId;
}

/**
 * Resolves a model definition from the curated catalog, or synthesizes a
 * non-free-tier custom entry with safe provider-appropriate capabilities.
 */
export function resolveModelCatalogEntry(
  provider: string | null | undefined,
  modelId: string | null | undefined
): ModelDefinition {
  const cleanId = canonicalModelId(provider, modelId);
  const normalizedId =
    provider === "fireworks" && cleanId && !cleanId.includes("/")
      ? `accounts/fireworks/models/${cleanId}`
      : cleanId;

  const curated = CURATED_MODELS.find(
    (m) => (m.id === cleanId || m.id === normalizedId) && (!provider || m.provider === provider)
  );
  if (curated) {
    return curated;
  }

  const resolvedProvider: LLMProvider = isKnownProvider(provider) ? provider : "openai_compatible";
  const providerMeta = PROVIDER_DEFINITIONS[resolvedProvider];

  return {
    id: cleanId || providerMeta.defaultModel || "custom-model",
    name: cleanId || `${providerMeta.shortName} Custom Model`,
    provider: resolvedProvider,
    providerName: providerMeta.name,
    category: "budget",
    tier: "paid",
    supportsFreeTier: false,
    isCustomPricing: true,
    paidInputCostPerM: 0,
    paidOutputCostPerM: 0,
    badge: "Custom Model",
    badgeType: "budget",
    description: "Custom model identifier billed directly by your selected provider.",
    rateLimitNote: "Custom / Provider-Billed",
    keyUrl: providerMeta.keyUrl,
    keyName: providerMeta.keyName,
    keyPlaceholder: providerMeta.keyPlaceholder,
    recommendedFreeRpm: 60,
    recommendedFreeDelaySeconds: 1,
    recommendedPaidDelaySeconds: 1,
    capabilities: getDefaultCapabilitiesForProvider(resolvedProvider),
  };
}

export interface ScrapeTriageEstimateConfig {
  linkedinActive?: boolean;
  linkedinDailyScrape?: number;
  linkedinQueryCount?: number;
  careersFutureActive?: boolean;
  careersFutureDailyScrape?: number;
  careersFutureQueryCount?: number;
}

export interface CostCalculationOptions {
  triage?: ScrapeTriageEstimateConfig;
}

const TRIAGE_CHUNK_SIZE = 18;
const MAX_TRIAGE_CANDIDATES_PER_FUNNEL = 120;

function estimateFunnelTriageUsage(
  dailyScrape: number,
  queryCount: number
): { calls: number; candidates: number } {
  const safeQueries = Math.max(1, queryCount);
  const safeScrape = Math.max(1, dailyScrape);
  // Scales continuously with daily scrape target (~2.5 candidates per kept job) + query card pool
  const candidates = Math.min(
    MAX_TRIAGE_CANDIDATES_PER_FUNNEL,
    Math.round(safeScrape * 2.5 + safeQueries * 4)
  );
  const calls = Math.max(1, Math.ceil(candidates / TRIAGE_CHUNK_SIZE));
  return { calls, candidates };
}

export function estimateScrapeTriageCalls(triage?: ScrapeTriageEstimateConfig): number {
  return estimateScrapeTriageUsage(triage).calls;
}

export function estimateScrapeTriageUsage(triage?: ScrapeTriageEstimateConfig): {
  calls: number;
  candidates: number;
  linkedinCalls: number;
  careersFutureCalls: number;
} {
  // Default onboarding fallback before Step 3 preferences are configured: 1 active LinkedIn funnel (15/day, 3 queries)
  if (!triage) {
    const li = estimateFunnelTriageUsage(15, 3);
    return {
      calls: li.calls,
      candidates: li.candidates,
      linkedinCalls: li.calls,
      careersFutureCalls: 0,
    };
  }
  let calls = 0;
  let candidates = 0;
  let linkedinCalls = 0;
  let careersFutureCalls = 0;
  if (triage.linkedinActive && (triage.linkedinQueryCount ?? 1) > 0) {
    const li = estimateFunnelTriageUsage(
      triage.linkedinDailyScrape ?? 15,
      triage.linkedinQueryCount ?? 3
    );
    calls += li.calls;
    candidates += li.candidates;
    linkedinCalls = li.calls;
  }
  if (triage.careersFutureActive && (triage.careersFutureQueryCount ?? 1) > 0) {
    const cf = estimateFunnelTriageUsage(
      triage.careersFutureDailyScrape ?? 15,
      triage.careersFutureQueryCount ?? 3
    );
    calls += cf.calls;
    candidates += cf.candidates;
    careersFutureCalls = cf.calls;
  }
  return { calls, candidates, linkedinCalls, careersFutureCalls };
}

/**
 * Calculates estimated monthly cost and quota usage based on daily volume, scrape triage, and tier.
 * Note: Stage 1 Scrape Triage = ~1-7 chunked calls/active funnel (LinkedIn/CareersFuture, <=18 cards/call).
 *       Stage 2 Job Scoring = 1 LLM request call per scored job.
 *       Stage 3 Resume Tailoring = 3-4 LLM request calls (Strategist + Copywriter + Rescore, plus a
 *       repair pass when the grounding check fails), averaged as TAILORING_CALLS_PER_RESUME.
 *       On free tiers, MANUAL_HEADROOM_SHARE of the daily cap is kept for retries and on-demand tools
 *       (cover letters, answers, outreach, interview prep): isBufferLow trips when less than that is left.
 */
/** Tailoring makes 3 AI calls, plus a 4th repair call roughly one time in three. */
export const TAILORING_CALLS_PER_RESUME = 3.3;
/** Share of a free daily limit kept for retries and things the user does by hand. */
export const MANUAL_HEADROOM_SHARE = 0.2;

/** What the calls and tokens of a day cost a month, and how they fit a free plan. */
interface DailyUse {
  calls: number;
  inputTokens: number;
  outputTokens: number;
}

interface PricedUse {
  monthlyInputTokens: number;
  monthlyOutputTokens: number;
  totalTokens: number;
  estimatedCost: number;
  formattedCost: string;
  isCustomPricing: boolean;
  dailyCalls: number;
  rpdCap: number | null;
  rpdUsagePercent: number;
  bufferRemaining: number | null;
  isBufferLow: boolean;
  isOverRpdQuota: boolean;
  recommendedDelaySeconds: number;
  recommendedDelayNote: string;
}

function priceUse(model: ModelDefinition, tier: "free" | "paid", use: DailyUse): PricedUse {
  const dailyCalls = use.calls;
  const monthlyInputTokens = use.inputTokens * 30;
  const monthlyOutputTokens = use.outputTokens * 30;
  const totalTokens = monthlyInputTokens + monthlyOutputTokens;

  if (model.isCustomPricing) {
    return {
      monthlyInputTokens,
      monthlyOutputTokens,
      totalTokens,
      estimatedCost: 0,
      formattedCost: "Custom / Provider-Billed",
      isCustomPricing: true,
      dailyCalls,
      rpdCap: null,
      rpdUsagePercent: 0,
      bufferRemaining: null,
      isBufferLow: false,
      isOverRpdQuota: false,
      recommendedDelaySeconds: 1,
      recommendedDelayNote: "1s delay (Adjust manually if your endpoint enforces lower RPM)",
    };
  }

  const isFree = tier === "free" && model.supportsFreeTier;
  const rpdCap = isFree ? model.freeRpd || 500 : null;

  const rpdUsagePercent = rpdCap ? Math.round((dailyCalls / rpdCap) * 100) : 0;
  const bufferRemaining = rpdCap !== null ? rpdCap - dailyCalls : null;
  const headroom = rpdCap !== null ? Math.max(5, Math.ceil(rpdCap * MANUAL_HEADROOM_SHARE)) : 0;
  const isBufferLow = bufferRemaining !== null && bufferRemaining < headroom && bufferRemaining >= 0;
  const isOverRpdQuota = rpdCap !== null && dailyCalls > rpdCap;

  if (isFree) {
    const recommendedDelaySeconds = model.recommendedFreeDelaySeconds;
    return {
      monthlyInputTokens,
      monthlyOutputTokens,
      totalTokens,
      estimatedCost: 0,
      formattedCost: "$0.00 / mo (100% Free)",
      isCustomPricing: false,
      dailyCalls,
      rpdCap,
      rpdUsagePercent,
      bufferRemaining,
      isBufferLow,
      isOverRpdQuota,
      recommendedDelaySeconds,
      recommendedDelayNote: `${recommendedDelaySeconds}s delay between requests (Safe for ${model.freeRpm || 5} RPM free tier limit)`,
    };
  }

  const cost =
    (monthlyInputTokens / 1_000_000) * model.paidInputCostPerM +
    (monthlyOutputTokens / 1_000_000) * model.paidOutputCostPerM;

  const formattedAmount =
    cost > 0 && cost < 1 ? cost.toFixed(3) : cost.toFixed(2);

  return {
    monthlyInputTokens,
    monthlyOutputTokens,
    totalTokens,
    estimatedCost: cost,
    formattedCost: `~$${formattedAmount} / mo`,
    isCustomPricing: false,
    dailyCalls,
    rpdCap: null,
    rpdUsagePercent: 0,
    bufferRemaining: null,
    isBufferLow: false,
    isOverRpdQuota: false,
    recommendedDelaySeconds: model.recommendedPaidDelaySeconds || 1,
    recommendedDelayNote: "1s delay (Pay-as-you-go high throughput)",
  };
}

const TAILORING_TOKENS = { input: 7500, output: 2200 };

/** Jobs a person opens a day. The main AI explains each one once, with the whole resume and post. */
const EXPLAINED_PER_DAY = 10;
const EXPLAINING_TOKENS = { input: 7000, output: 700 };
/** When the main AI sorts too: posts read a day on each site, and new titles found. Rounded up. */
const POSTS_PER_SITE = 40;
const TITLES_PER_SITE = 120;
const POSTS_PER_CALL = 5;
const TITLES_PER_CALL = 40;
const SORTING_TOKENS = { post: { input: 1700, output: 250 }, title: { input: 60, output: 15 }, call: 1200 };

export interface MainAiCost extends PricedUse {
  explainingCalls: number;
  tailoringCalls: number;
  sortingCalls: number;
}

/** What the main AI does in a day of hourly visits. Google's fast sorter is free and isn't in it. */
export function calculateMainAiCost(
  model: ModelDefinition,
  tier: "free" | "paid",
  { resumesPerDay, sites, sorts }: { resumesPerDay: number; sites: number; sorts: boolean }
): MainAiCost {
  const posts = sorts ? sites * POSTS_PER_SITE : 0;
  const titles = sorts ? sites * TITLES_PER_SITE : 0;
  const sortingCalls = Math.ceil(posts / POSTS_PER_CALL) + Math.ceil(titles / TITLES_PER_CALL);
  const tailoringCalls = Math.ceil(resumesPerDay * TAILORING_CALLS_PER_RESUME);
  const priced = priceUse(model, tier, {
    calls: EXPLAINED_PER_DAY + tailoringCalls + sortingCalls,
    inputTokens:
      EXPLAINED_PER_DAY * EXPLAINING_TOKENS.input +
      resumesPerDay * TAILORING_TOKENS.input +
      posts * SORTING_TOKENS.post.input +
      titles * SORTING_TOKENS.title.input +
      sortingCalls * SORTING_TOKENS.call,
    outputTokens:
      EXPLAINED_PER_DAY * EXPLAINING_TOKENS.output +
      resumesPerDay * TAILORING_TOKENS.output +
      posts * SORTING_TOKENS.post.output +
      titles * SORTING_TOKENS.title.output,
  });
  return { ...priced, explainingCalls: EXPLAINED_PER_DAY, tailoringCalls, sortingCalls };
}

/** The search on GitHub, which still does one big search a day. */
export function calculateMonthlyCost(
  model: ModelDefinition,
  tier: "free" | "paid",
  jobsPerDay: number,
  resumesPerDay: number,
  options?: CostCalculationOptions
): PricedUse & { triageCalls: number; scoringCalls: number; tailoringCalls: number } {
  const triageUsage = estimateScrapeTriageUsage(options?.triage);
  const triageCalls = triageUsage.calls;
  const scoringCalls = jobsPerDay * 1;
  const tailoringCalls = Math.ceil(resumesPerDay * TAILORING_CALLS_PER_RESUME);

  // Every job is checked against the resume and the search plan.
  const scoringInputPerJob = 3200;
  const scoringOutputPerJob = 550;
  // Base prompt + resume digest per chunk (~700 in, ~150 out) plus per-card tokens (~35 in, ~6 out)
  const triageInputPerDay = triageCalls * 700 + triageUsage.candidates * 35;
  const triageOutputPerDay = triageCalls * 150 + triageUsage.candidates * 6;

  const priced = priceUse(model, tier, {
    calls: triageCalls + scoringCalls + tailoringCalls,
    inputTokens: triageInputPerDay + jobsPerDay * scoringInputPerJob + resumesPerDay * TAILORING_TOKENS.input,
    outputTokens: triageOutputPerDay + jobsPerDay * scoringOutputPerJob + resumesPerDay * TAILORING_TOKENS.output,
  });
  return { ...priced, triageCalls, scoringCalls, tailoringCalls };
}
