import { isSameLLMTarget } from "@/lib/security/settings-secrets";
import type { LLMProvider } from "@/types";
import {
  canonicalModelId,
  resolveModelCatalogEntry,
  type ReasoningEffortLevel,
} from "@/lib/setup/modelCatalog";
import {
  PROVIDER_ADAPTERS,
  validateBaseUrl,
  type LLMResult,
  type ThinkingMode,
} from "./adapters";

export { type LLMResult, type ThinkingMode };
export type ReasoningEffort = ReasoningEffortLevel;

export const SUPPORTED_LLM_PROVIDERS: readonly LLMProvider[] = [
  "gemini",
  "openai",
  "anthropic",
  "fireworks",
  "openai_compatible",
] as const;

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

export interface CallLLMOptions {
  prompt: string;
  systemPrompt?: string;
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  stopSequences?: string[];
  jsonMode?: boolean;
  jsonSchema?: Record<string, unknown>;
  thinkingMode?: ThinkingMode;
  reasoningEffort?: ReasoningEffort;
  thinkingBudget?: number;
  timeoutMs?: number;
  apiKeyOverride?: string;
  modelOverride?: string;
  providerOverride?: string;
  baseUrlOverride?: string | null;
}

export function isSupportedLLMProvider(value: unknown): value is LLMProvider {
  return (
    typeof value === "string" &&
    (SUPPORTED_LLM_PROVIDERS as readonly string[]).includes(value.toLowerCase())
  );
}

/**
 * Validates provider, model, API key, and optional base URL consistently across UI, API routes, and CLI workers.
 */
export function validateLLMSettings(input: {
  provider?: unknown;
  model?: unknown;
  apiKey?: string | null;
  baseUrl?: string | null;
}): {
  provider: LLMProvider;
  model: string;
  apiKey: string;
  baseUrl?: string;
} {
  const rawProvider = typeof input.provider === "string" ? input.provider.trim().toLowerCase() : "";
  if (!rawProvider) {
    throw new Error(
      "LLM provider not configured. Please open Settings -> AI Engine & Models and select a provider."
    );
  }

  if (!isSupportedLLMProvider(rawProvider)) {
    throw new Error(
      `Unsupported or legacy LLM provider "${rawProvider}". Please open Settings -> AI Engine & Models and select one of: Google Gemini, OpenAI, Anthropic, Fireworks AI, or OpenAI-Compatible.`
    );
  }

  const provider: LLMProvider = rawProvider;
  const apiKey = (input.apiKey || "").replace(/["']/g, "").trim();
  let model = (typeof input.model === "string" ? input.model : "").replace(/["']/g, "").trim();

  if (!model) {
    if (provider === "gemini") {
      model = DEFAULT_GEMINI_MODEL;
    } else {
      throw new Error(
        `LLM model ID is missing for provider "${provider}". Please select or enter a model in Settings -> AI Engine & Models.`
      );
    }
  }

  let baseUrl: string | undefined;
  if (provider === "openai_compatible") {
    const checked = validateBaseUrl(input.baseUrl);
    baseUrl = checked.url;
    if (!apiKey && !checked.isLocalhost) {
      throw new Error(
        "API key is required for remote OpenAI-Compatible endpoints. Please configure it in Settings -> AI Engine & Models."
      );
    }
  } else if (!apiKey) {
    throw new Error(
      "LLM API key not configured. Please configure your AI provider and API key in Settings or complete the Setup Wizard."
    );
  }

  // Silently re-route retired models (e.g. old DeepSeek V4.1 Flash) to their replacement.
  model = canonicalModelId(provider, model);

  return { provider, model, apiKey, baseUrl };
}

/**
 * Classifies whether an SDK or transport error is transient and safe to retry.
 * Auth/model/validation errors (400, 401, 403, 404, 422) fail immediately.
 */
export function isTransientLLMError(err: unknown): boolean {
  const anyErr = err as any;
  if (anyErr?.name === "LLMTimeoutError") return false;
  const status: number | undefined = anyErr?.status ?? anyErr?.statusCode;

  if (typeof status === "number") {
    if (status === 429 || status === 408 || status === 529 || (status >= 500 && status < 600)) {
      return true;
    }
    if (status >= 400 && status < 500) {
      return false;
    }
  }

  const name = String(anyErr?.name || "");
  if (
    name === "APIConnectionTimeoutError" ||
    name === "APIConnectionError" ||
    name === "RateLimitError" ||
    name === "InternalServerError" ||
    name === "AbortError" ||
    name === "TimeoutError"
  ) {
    return true;
  }

  const msg = String(anyErr?.message || "").toLowerCase();
  const code = String(anyErr?.code || anyErr?.cause?.code || "").toUpperCase();

  if (
    ["ETIMEDOUT", "ECONNRESET", "ECONNREFUSED", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"].includes(code)
  ) {
    return true;
  }

  return (
    msg.includes("429") ||
    msg.includes("resource_exhausted") ||
    msg.includes("too many requests") ||
    msg.includes("rate limit") ||
    msg.includes("overloaded") ||
    msg.includes("timed out") ||
    msg.includes("timeout") ||
    msg.includes("fetch failed")
  );
}

function formatProviderError(provider: LLMProvider, err: unknown, timeoutMs?: number): Error {
  const anyErr = err as any;
  const status = anyErr?.status ?? anyErr?.statusCode;
  const rawMessage = anyErr?.message || String(err);
  const isTimeout =
    anyErr?.name === "AbortError" ||
    anyErr?.name === "TimeoutError" ||
    /operation was aborted|aborted due to timeout|timed out/i.test(rawMessage);
  const label =
    provider === "gemini"
      ? "Google Gemini"
      : provider === "openai"
      ? "OpenAI"
      : provider === "anthropic"
      ? "Anthropic"
      : provider === "fireworks"
      ? "Fireworks AI"
      : "OpenAI-Compatible";

  if (rawMessage.startsWith(`${label} API error`) || rawMessage.startsWith(`${label} `)) {
    return err instanceof Error ? err : new Error(rawMessage);
  }

  if (isTimeout) {
    const secs = timeoutMs ? Math.round(timeoutMs / 1000) : null;
    const timeoutErr = new Error(
      `${label} took too long to answer${secs ? ` (over ${secs}s)` : ""}. Free plans can be slow at busy times. Please try again.`
    );
    // Not retried: the provider usually still finishes (and bills) the request, so retrying a
    // timeout costs quota again and rarely helps.
    timeoutErr.name = "LLMTimeoutError";
    return timeoutErr;
  }

  // Keep the status: isTransientLLMError needs it to retry 5xx errors.
  return Object.assign(
    new Error(status ? `${label} API error (${status}): ${rawMessage}` : `${label} error: ${rawMessage}`),
    { status }
  );
}

/**
 * Unified LLM Gateway returning full response text + normalized usage metadata.
 */
export async function callLLMWithResult(
  options: CallLLMOptions,
  maxRetries = 3
): Promise<LLMResult> {
  let attempt = 0;
  while (attempt < maxRetries) {
    try {
      return await executeGatewayCall(options);
    } catch (err: unknown) {
      attempt++;
      if (isTransientLLMError(err) && attempt < maxRetries) {
        const baseDelay = Math.min(30000, 1500 * 2 ** (attempt - 1));
        const jitter = Math.floor(Math.random() * 500);
        const backoffMs = baseDelay + jitter;
        const msg = (err as any)?.message || String(err);
        console.warn(
          `[LLM Gateway] Transient error (${msg.slice(0, 100)}). Retrying in ${backoffMs}ms (attempt ${attempt}/${maxRetries})...`
        );
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
        continue;
      }
      throw err;
    }
  }

  throw new Error(
    "LLM Gateway: Maximum retries exceeded due to rate limits or transient provider errors."
  );
}

/**
 * Single unified LLM Gateway for the entire application (text convenience wrapper).
 */
export async function callLLM(
  options: CallLLMOptions,
  maxRetries = 3
): Promise<string> {
  const result = await callLLMWithResult(options, maxRetries);
  return result.text;
}

async function executeGatewayCall({
  prompt,
  systemPrompt,
  temperature = 0.2,
  topP,
  maxTokens,
  stopSequences,
  jsonMode = false,
  jsonSchema,
  thinkingMode,
  reasoningEffort,
  thinkingBudget,
  // Thinking models (e.g. Gemini 3 at its default "high" level) often need well over 35s.
  timeoutMs = 90000,
  apiKeyOverride,
  modelOverride,
  providerOverride,
  baseUrlOverride,
}: CallLLMOptions): Promise<LLMResult> {
  let apiKey = apiKeyOverride;
  let model = modelOverride;
  let rawProvider = providerOverride?.trim().toLowerCase();
  let baseUrl = baseUrlOverride ?? undefined;

  // Fetch dynamic config from Supabase app_settings (Single Source of Truth)
  if (!apiKey || !model || !rawProvider || (rawProvider === "openai_compatible" && !baseUrl)) {
    try {
      const { getAppSettings } = await import("@/lib/supabase/queries");
      const dbSettings = await getAppSettings();
      // When the caller targets an explicit provider/endpoint (e.g. "Test connection"), only
      // fall back to the stored key if it belongs to that same provider/endpoint.
      const explicitTarget = providerOverride !== undefined || baseUrlOverride !== undefined;
      const storedKeyMatchesTarget =
        !explicitTarget ||
        isSameLLMTarget(dbSettings, {
          provider: rawProvider ?? dbSettings?.llm_provider,
          baseUrl: baseUrl ?? dbSettings?.llm_base_url,
        });
      if (!apiKey && dbSettings?.llm_api_key && storedKeyMatchesTarget) {
        apiKey = dbSettings.llm_api_key;
      }
      if (!model && dbSettings?.llm_model) {
        model = dbSettings.llm_model;
      }
      if (!rawProvider && dbSettings?.llm_provider) {
        rawProvider = String(dbSettings.llm_provider).trim().toLowerCase();
      }
      if (!baseUrl && dbSettings?.llm_base_url) {
        baseUrl = dbSettings.llm_base_url;
      }
    } catch {
      // Ignore database lookup error if DB not yet reachable
    }
  }

  const validated = validateLLMSettings({
    provider: rawProvider,
    model,
    apiKey,
    baseUrl,
  });

  const modelEntry = resolveModelCatalogEntry(validated.provider, validated.model);
  const capabilities = modelEntry.capabilities;
  const clampedMaxTokens =
    maxTokens !== undefined ? Math.max(1, Math.min(maxTokens, capabilities.maxOutputTokens)) : undefined;

  const adapter = PROVIDER_ADAPTERS[validated.provider];

  try {
    return await adapter({
      provider: validated.provider,
      model: validated.model,
      apiKey: validated.apiKey,
      baseUrl: validated.baseUrl,
      prompt,
      systemPrompt,
      temperature,
      topP,
      maxTokens: clampedMaxTokens,
      stopSequences,
      jsonMode,
      jsonSchema,
      thinkingMode,
      reasoningEffort,
      thinkingBudget,
      timeoutMs,
      capabilities,
    });
  } catch (err) {
    throw formatProviderError(validated.provider, err, timeoutMs);
  }
}
