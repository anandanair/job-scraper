import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI, type ThinkingConfig } from "@google/genai";
import OpenAI from "openai";
import type { LLMProvider } from "@/types";
import type {
  ModelCapabilities,
  ReasoningEffortLevel,
} from "@/lib/setup/modelCatalog";

export type ThinkingMode = "off" | "auto" | "enabled";

export interface LLMResult {
  text: string;
  provider: LLMProvider;
  model: string;
  finishReason?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    reasoningTokens?: number;
    totalTokens?: number;
  };
}

export interface AdapterRequest {
  provider: LLMProvider;
  model: string;
  apiKey: string;
  baseUrl?: string;
  prompt: string;
  systemPrompt?: string;
  temperature: number;
  topP?: number;
  maxTokens?: number;
  stopSequences?: string[];
  jsonMode: boolean;
  jsonSchema?: Record<string, unknown>;
  thinkingMode?: ThinkingMode;
  reasoningEffort?: ReasoningEffortLevel;
  thinkingBudget?: number;
  timeoutMs: number;
  capabilities: ModelCapabilities;
}

export type ProviderAdapter = (req: AdapterRequest) => Promise<LLMResult>;

const FIREWORKS_BASE_URL = "https://api.fireworks.ai/inference/v1";

const EFFORT_SCALE: readonly ReasoningEffortLevel[] = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];

/**
 * Extra output tokens reserved for thinking, per effort level. Thinking models count their
 * reasoning tokens against max_tokens, so a caller's maxTokens (sized for the visible answer)
 * would otherwise be eaten by reasoning and come back empty (finish_reason=length).
 */
export const REASONING_HEADROOM: Record<ReasoningEffortLevel, number> = {
  none: 0,
  minimal: 1024,
  low: 4096,
  medium: 8192,
  high: 16384,
  xhigh: 24576,
  max: 32768,
};

/** Adds thinking headroom to a caller's answer budget, capped at the model's output limit. */
export function withReasoningHeadroom(
  maxTokens: number | undefined,
  effort: ReasoningEffortLevel | undefined,
  modelMaxOutput: number,
): number | undefined {
  if (maxTokens === undefined || !effort || effort === "none") return maxTokens;
  return Math.min(modelMaxOutput, maxTokens + REASONING_HEADROOM[effort]);
}

/** Answer budget plus Gemini thinking headroom (fixed budget, dynamic, or thinking level). */
function geminiMaxOutputTokens(req: AdapterRequest, config?: ThinkingConfig): number | undefined {
  if (req.maxTokens === undefined || !config) return req.maxTokens;
  const cap = req.capabilities.maxOutputTokens;
  if (typeof config.thinkingBudget === "number") {
    if (config.thinkingBudget === 0) return req.maxTokens;
    const extra = config.thinkingBudget > 0 ? config.thinkingBudget : REASONING_HEADROOM.medium;
    return Math.min(cap, req.maxTokens + extra);
  }
  const level = String(config.thinkingLevel || "").toLowerCase() as ReasoningEffortLevel;
  return withReasoningHeadroom(req.maxTokens, EFFORT_SCALE.includes(level) ? level : "medium", cap);
}

/**
 * Maps a requested reasoning effort level onto the closest supported level for a model.
 */
export function resolveSupportedEffort(
  requested: ReasoningEffortLevel,
  supported?: readonly ReasoningEffortLevel[]
): ReasoningEffortLevel {
  if (!supported || supported.length === 0) {
    return requested;
  }
  if (supported.includes(requested)) {
    return requested;
  }

  const reqIdx = EFFORT_SCALE.indexOf(requested);
  let best = supported[0];
  let bestDist = Infinity;

  for (const cand of supported) {
    const candIdx = EFFORT_SCALE.indexOf(cand);
    const dist = Math.abs(candIdx - reqIdx);
    // On tie, prefer slightly lower effort for safety
    if (dist < bestDist || (dist === bestDist && candIdx < EFFORT_SCALE.indexOf(best))) {
      best = cand;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Validates a custom OpenAI-compatible base URL and checks whether it targets localhost.
 */
export function validateBaseUrl(rawUrl?: string | null): {
  url: string;
  isLocalhost: boolean;
} {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    throw new Error(
      "Base URL is required for the OpenAI-Compatible provider. Configure it in Settings -> AI Engine & Models."
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid Base URL "${trimmed}". Expected a valid http:// or https:// URL.`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Invalid Base URL protocol "${parsed.protocol}". Only http:// and https:// are supported.`
    );
  }

  const host = parsed.hostname.toLowerCase();
  const isLocalhost =
    host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";

  return {
    url: trimmed.replace(/\/+$/, ""),
    isLocalhost,
  };
}

function ensureJsonKeyword(text: string | undefined): string {
  const base = (text || "").trim();
  if (/\bjson\b/i.test(base)) {
    return base;
  }
  return base
    ? `${base}\n\nRespond strictly with valid JSON.`
    : "Respond strictly with valid JSON.";
}

function stripInlineThinkTags(content: string): string {
  return content.replace(/<think>[\s\S]*?<\/think>\s*/gi, "").trim();
}

/**
 * Determines whether sampling parameters (temperature, top_p) should be sent.
 * Thinking/reasoning models perform best at their native default temperature (1.0 / omitted)
 * while thinking is active; custom temperatures are sent only for non-thinking models
 * or when thinking/reasoning is explicitly disabled.
 */
export function shouldSendSamplingParams(
  req: AdapterRequest,
  options?: { resolvedEffort?: ReasoningEffortLevel; geminiThinkingConfig?: ThinkingConfig }
): boolean {
  if (!req.capabilities.supportsTemperature) {
    return false;
  }
  if (!req.capabilities.supportsThinking) {
    return true;
  }
  if (req.provider === "gemini") {
    return options?.geminiThinkingConfig?.thinkingBudget === 0;
  }
  return options?.resolvedEffort === "none";
}

function buildGeminiThinkingConfig(req: AdapterRequest): ThinkingConfig | undefined {
  const { capabilities, thinkingMode, reasoningEffort, thinkingBudget } = req;
  if (!capabilities.supportsThinking) {
    return undefined;
  }
  if (
    thinkingMode === undefined &&
    reasoningEffort === undefined &&
    thinkingBudget === undefined
  ) {
    return undefined;
  }

  const supported = capabilities.supportedEfforts || ["minimal", "low", "medium", "high"];

  if (thinkingMode === "off" || reasoningEffort === "none") {
    if (capabilities.thinkingStyle === "budget") {
      return { thinkingBudget: 0 };
    }
    return {
      thinkingLevel: resolveSupportedEffort("minimal", supported) as ThinkingConfig["thinkingLevel"],
    };
  }

  if (thinkingBudget !== undefined) {
    return { thinkingBudget };
  }

  if (reasoningEffort) {
    return {
      thinkingLevel: resolveSupportedEffort(reasoningEffort, supported) as ThinkingConfig["thinkingLevel"],
    };
  }

  if (thinkingMode === "enabled") {
    return {
      thinkingLevel: resolveSupportedEffort("medium", supported) as ThinkingConfig["thinkingLevel"],
    };
  }

  if (thinkingMode === "auto") {
    return { thinkingBudget: -1 };
  }

  return undefined;
}

/**
 * Google Gemini official SDK adapter (@google/genai).
 */
async function geminiAdapter(req: AdapterRequest): Promise<LLMResult> {
  const ai = new GoogleGenAI({ apiKey: req.apiKey });
  const thinkingConfig = buildGeminiThinkingConfig(req);
  const allowSamplingParams = shouldSendSamplingParams(req, {
    geminiThinkingConfig: thinkingConfig,
  });

  const response = await ai.models.generateContent({
    model: req.model,
    contents: req.prompt,
    config: {
      ...(req.systemPrompt ? { systemInstruction: req.systemPrompt } : {}),
      ...(allowSamplingParams ? { temperature: req.temperature } : {}),
      ...(allowSamplingParams && req.topP !== undefined ? { topP: req.topP } : {}),
      ...(req.maxTokens !== undefined
        ? { maxOutputTokens: geminiMaxOutputTokens(req, thinkingConfig) }
        : {}),
      ...(req.stopSequences?.length ? { stopSequences: req.stopSequences } : {}),
      ...(thinkingConfig ? { thinkingConfig } : {}),
      ...(req.jsonMode ? { responseMimeType: "application/json" } : {}),
      ...(req.jsonMode && req.jsonSchema ? { responseJsonSchema: req.jsonSchema } : {}),
      abortSignal: AbortSignal.timeout(req.timeoutMs),
    },
  });

  let text = response.text || "";
  if (!text) {
    const parts = response.candidates?.[0]?.content?.parts || [];
    text = parts
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("");
  }

  const finishReason = response.candidates?.[0]?.finishReason;
  if (!text) {
    throw new Error(
      `Gemini model "${req.model}" returned empty text (finishReason=${finishReason || "unknown"}).`
    );
  }

  const um = response.usageMetadata;
  return {
    text,
    provider: req.provider,
    model: req.model,
    finishReason: finishReason ? String(finishReason) : undefined,
    usage: um
      ? {
          inputTokens: um.promptTokenCount,
          outputTokens: um.candidatesTokenCount,
          reasoningTokens: um.thoughtsTokenCount,
          totalTokens: um.totalTokenCount,
        }
      : undefined,
  };
}

/**
 * Anthropic official SDK adapter (@anthropic-ai/sdk).
 * Uses native adaptive thinking + output_config.effort + output_config.format.
 */
async function anthropicAdapter(req: AdapterRequest): Promise<LLMResult> {
  const client = new Anthropic({
    apiKey: req.apiKey,
    timeout: req.timeoutMs,
    maxRetries: 0,
  });

  const { capabilities, thinkingMode, reasoningEffort, thinkingBudget } = req;

  let thinking: Anthropic.Messages.ThinkingConfigParam | undefined;
  let effort: Anthropic.Messages.OutputConfig["effort"] | undefined;

  if (capabilities.supportsThinking) {
    if (thinkingMode === "off" || reasoningEffort === "none") {
      if (capabilities.canDisableThinking === false) {
        // Thinking is always on for this model (explicit disable returns 400) - run at lowest effort instead.
        effort = "low";
      } else {
        thinking = { type: "disabled" };
      }
    } else if (thinkingBudget !== undefined && capabilities.thinkingStyle === "budget") {
      thinking = {
        type: "enabled",
        budget_tokens: Math.max(1024, thinkingBudget),
      };
    } else if (
      thinkingMode === "enabled" ||
      thinkingMode === "auto" ||
      reasoningEffort !== undefined ||
      thinkingBudget !== undefined
    ) {
      thinking = { type: "adaptive" };
      if (reasoningEffort) {
        const mapped = resolveSupportedEffort(
          reasoningEffort,
          capabilities.supportedEfforts || ["low", "medium", "high", "xhigh", "max"]
        );
        if (mapped !== "none" && mapped !== "minimal") {
          effort = mapped;
        }
      }
    }
  }

  let maxTokens = req.maxTokens ?? Math.min(8192, capabilities.maxOutputTokens);
  if (thinking?.type === "enabled" && maxTokens <= thinking.budget_tokens) {
    maxTokens = Math.min(capabilities.maxOutputTokens, thinking.budget_tokens + 2048);
  }

  const outputConfig: Anthropic.Messages.OutputConfig | undefined =
    req.jsonMode || effort
      ? {
          ...(effort ? { effort } : {}),
          ...(req.jsonMode
            ? {
                format: {
                  type: "json_schema" as const,
                  schema: req.jsonSchema ?? {
                    type: "object",
                    additionalProperties: true,
                  },
                },
              }
            : {}),
        }
      : undefined;

  const response = await client.messages.create({
    model: req.model,
    max_tokens: maxTokens,
    ...(req.systemPrompt ? { system: req.systemPrompt } : {}),
    ...(req.stopSequences?.length ? { stop_sequences: req.stopSequences } : {}),
    ...(thinking ? { thinking } : {}),
    ...(outputConfig ? { output_config: outputConfig } : {}),
    messages: [{ role: "user", content: req.prompt }],
  });

  const textBlock = response.content.find((block) => block.type === "text" && block.text);
  if (textBlock && textBlock.type === "text") {
    return {
      text: textBlock.text,
      provider: req.provider,
      model: req.model,
      finishReason: response.stop_reason || undefined,
      usage: response.usage
        ? {
            inputTokens: response.usage.input_tokens,
            outputTokens: response.usage.output_tokens,
            totalTokens: response.usage.input_tokens + response.usage.output_tokens,
          }
        : undefined,
    };
  }

  throw new Error(
    `Anthropic model "${req.model}" returned empty content (stop_reason=${response.stop_reason || "unknown"}).`
  );
}

function resolveOpenAIReasoningEffort(req: AdapterRequest): ReasoningEffortLevel | undefined {
  const { capabilities, thinkingMode, reasoningEffort, thinkingBudget } = req;
  if (!capabilities.supportsThinking) {
    return undefined;
  }

  const supported = capabilities.supportedEfforts || ["none", "low", "medium", "high", "max"];

  if (thinkingMode === "off" || reasoningEffort === "none") {
    return supported.includes("none") ? "none" : undefined;
  }
  if (reasoningEffort) {
    return resolveSupportedEffort(reasoningEffort, supported);
  }
  if (thinkingBudget !== undefined) {
    if (thinkingBudget <= 0) return supported.includes("none") ? "none" : undefined;
    if (thinkingBudget <= 2048) return resolveSupportedEffort("low", supported);
    if (thinkingBudget <= 8192) return resolveSupportedEffort("medium", supported);
    return resolveSupportedEffort("high", supported);
  }
  if (thinkingMode === "enabled") {
    return resolveSupportedEffort("medium", supported);
  }
  return undefined;
}

/**
 * OpenAI official SDK adapter using the modern Responses API (client.responses.create).
 */
async function openaiAdapter(req: AdapterRequest): Promise<LLMResult> {
  const client = new OpenAI({
    apiKey: req.apiKey,
    timeout: req.timeoutMs,
    maxRetries: 0,
  });

  const needsJsonHint =
    req.jsonMode && !req.jsonSchema && !/\bjson\b/i.test(`${req.systemPrompt || ""}\n${req.prompt}`);
  const instructions = needsJsonHint ? ensureJsonKeyword(req.systemPrompt) : req.systemPrompt;

  const resolvedEffort = resolveOpenAIReasoningEffort(req);
  const isOSeries = /^o\d/i.test(req.model);
  const allowSamplingParams = !isOSeries && shouldSendSamplingParams(req, { resolvedEffort });

  const response = await client.responses.create({
    model: req.model,
    ...(instructions ? { instructions } : {}),
    input: req.prompt,
    ...(allowSamplingParams ? { temperature: req.temperature } : {}),
    ...(allowSamplingParams && req.topP !== undefined ? { top_p: req.topP } : {}),
    ...(req.maxTokens !== undefined
      ? {
          max_output_tokens: withReasoningHeadroom(
            req.maxTokens,
            resolvedEffort,
            req.capabilities.maxOutputTokens,
          ),
        }
      : {}),
    ...(resolvedEffort ? { reasoning: { effort: resolvedEffort as OpenAI.Reasoning["effort"] } } : {}),
    ...(req.jsonMode
      ? {
          text: {
            format: req.jsonSchema
              ? {
                  type: "json_schema" as const,
                  name: "structured_response",
                  schema: req.jsonSchema,
                  strict: true,
                }
              : { type: "json_object" as const },
          },
        }
      : {}),
  });

  const text = response.output_text;
  if (text) {
    return {
      text,
      provider: req.provider,
      model: req.model,
      finishReason: response.status || undefined,
      usage: response.usage
        ? {
            inputTokens: response.usage.input_tokens,
            outputTokens: response.usage.output_tokens,
            reasoningTokens: response.usage.output_tokens_details?.reasoning_tokens,
            totalTokens: response.usage.total_tokens,
          }
        : undefined,
    };
  }

  throw new Error(
    `OpenAI model "${req.model}" returned empty output (status=${response.status || "unknown"}).`
  );
}

function classifyRejectedChatParam(
  err: unknown
): "response_format" | "reasoning_effort" | "temperature" | null {
  const status = (err as any)?.status ?? (err as any)?.statusCode;
  if (status !== 400 && status !== 422) return null;
  const msg = String((err as any)?.message || "").toLowerCase();

  if (
    msg.includes("response_format") ||
    msg.includes("json_object") ||
    msg.includes("json_schema") ||
    msg.includes("structured")
  ) {
    return "response_format";
  }
  if (msg.includes("reasoning_effort") || msg.includes("reasoning")) {
    return "reasoning_effort";
  }
  if (msg.includes("temperature")) {
    return "temperature";
  }
  return null;
}

/**
 * Shared OpenAI Chat Completions adapter for Fireworks AI and custom OpenAI-compatible endpoints.
 */
function createOpenAIChatAdapter(mode: "fireworks" | "openai_compatible"): ProviderAdapter {
  return async (req: AdapterRequest): Promise<LLMResult> => {
    let baseURL = FIREWORKS_BASE_URL;
    let resolvedApiKey = req.apiKey;
    let resolvedModel = req.model;

    if (mode === "fireworks") {
      if (!resolvedModel.includes("/")) {
        resolvedModel = `accounts/fireworks/models/${resolvedModel}`;
      }
    } else {
      const checked = validateBaseUrl(req.baseUrl);
      baseURL = checked.url;
      if (!resolvedApiKey && checked.isLocalhost) {
        resolvedApiKey = "local-no-key";
      }
    }

    const client = new OpenAI({
      apiKey: resolvedApiKey,
      baseURL,
      timeout: req.timeoutMs,
      maxRetries: 0,
    });

    const initialEffort = resolveOpenAIReasoningEffort(req);
    const maxTokens =
      withReasoningHeadroom(req.maxTokens, initialEffort, req.capabilities.maxOutputTokens) ??
      Math.min(8192, req.capabilities.maxOutputTokens);

    let useResponseFormat = req.jsonMode;
    let useReasoningEffort = initialEffort;
    let useTemperature = shouldSendSamplingParams(req, { resolvedEffort: initialEffort });

    const executeChat = async (): Promise<LLMResult> => {
      const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
      const sysText =
        req.jsonMode && !useResponseFormat ? ensureJsonKeyword(req.systemPrompt) : req.systemPrompt;
      if (sysText) {
        messages.push({ role: "system", content: sysText });
      }
      messages.push({ role: "user", content: req.prompt });

      const completion = await client.chat.completions.create({
        model: resolvedModel,
        messages,
        max_tokens: maxTokens,
        ...(useTemperature ? { temperature: req.temperature } : {}),
        ...(useTemperature && req.topP !== undefined ? { top_p: req.topP } : {}),
        ...(req.stopSequences?.length ? { stop: req.stopSequences } : {}),
        ...(useReasoningEffort
          ? { reasoning_effort: useReasoningEffort as OpenAI.Chat.Completions.ChatCompletionCreateParams["reasoning_effort"] }
          : {}),
        ...(useResponseFormat
          ? {
              response_format: req.jsonSchema
                ? {
                    type: "json_schema" as const,
                    json_schema: {
                      name: "structured_response",
                      schema: req.jsonSchema,
                      strict: true,
                    },
                  }
                : { type: "json_object" as const },
            }
          : {}),
      });

      const rawContent = completion.choices?.[0]?.message?.content;
      const cleaned = rawContent ? stripInlineThinkTags(rawContent) : "";
      if (cleaned) {
        return {
          text: cleaned,
          provider: req.provider,
          model: resolvedModel,
          finishReason: completion.choices?.[0]?.finish_reason || undefined,
          usage: completion.usage
            ? {
                inputTokens: completion.usage.prompt_tokens,
                outputTokens: completion.usage.completion_tokens,
                reasoningTokens: completion.usage.completion_tokens_details?.reasoning_tokens,
                totalTokens: completion.usage.total_tokens,
              }
            : undefined,
        };
      }

      const finishReason = completion.choices?.[0]?.finish_reason || "unknown";
      throw new Error(
        `${mode === "fireworks" ? "Fireworks" : "OpenAI-Compatible"} model "${resolvedModel}" returned empty content (finish_reason=${finishReason}).`
      );
    };

    // Up to 3 compatibility fallbacks if an endpoint rejects optional parameters (response_format, reasoning_effort, temperature)
    for (let fallbackStep = 0; fallbackStep < 3; fallbackStep++) {
      try {
        return await executeChat();
      } catch (err) {
        const rejected = classifyRejectedChatParam(err);
        if (rejected === "response_format" && useResponseFormat) {
          useResponseFormat = false;
          continue;
        }
        if (rejected === "reasoning_effort" && useReasoningEffort) {
          useReasoningEffort = undefined;
          continue;
        }
        if (rejected === "temperature" && useTemperature) {
          useTemperature = false;
          continue;
        }
        throw err;
      }
    }

    return await executeChat();
  };
}

export const PROVIDER_ADAPTERS: Record<LLMProvider, ProviderAdapter> = {
  gemini: geminiAdapter,
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
  fireworks: createOpenAIChatAdapter("fireworks"),
  openai_compatible: createOpenAIChatAdapter("openai_compatible"),
};
