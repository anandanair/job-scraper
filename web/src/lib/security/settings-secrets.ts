import type { AppSettings } from "@/types";

/**
 * Helpers that keep the stored API keys (main AI and sorter) on the server.
 *
 * - `redactAppSettings` strips the keys from any settings object sent to the browser and
 *   replaces each with `<key>_set` / `<key>_hint`.
 * - `resolveStoredApiKey` decides whether a blank submitted key may fall back to the stored
 *   key. It only does so when the provider (and, for OpenAI-compatible endpoints, the base
 *   URL) is unchanged, so a stored key is never sent to a different endpoint.
 */

export type RedactedAppSettings = AppSettings & {
  llm_api_key: string;
  llm_api_key_set: boolean;
  llm_api_key_hint: string | null;
  sorter_api_key: string;
  sorter_api_key_set: boolean;
  sorter_api_key_hint: string | null;
};

export function maskApiKey(key: string | null | undefined): string | null {
  const trimmed = (key || "").trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return "••••";
  return `••••${trimmed.slice(-4)}`;
}

export function redactAppSettings(settings: AppSettings): RedactedAppSettings;
export function redactAppSettings(settings: AppSettings | null): RedactedAppSettings | null;
export function redactAppSettings(settings: AppSettings | null): RedactedAppSettings | null {
  if (!settings) return null;
  const key = typeof settings.llm_api_key === "string" ? settings.llm_api_key : "";
  const sorterKey = typeof settings.sorter_api_key === "string" ? settings.sorter_api_key : "";
  return {
    ...settings,
    llm_api_key: "",
    llm_api_key_set: key.trim().length > 0,
    llm_api_key_hint: maskApiKey(key),
    sorter_api_key: "",
    sorter_api_key_set: sorterKey.trim().length > 0,
    sorter_api_key_hint: maskApiKey(sorterKey),
  };
}

function normalizeUrl(url: string | null | undefined): string {
  return (url || "").trim().replace(/\/+$/, "").toLowerCase();
}

function normalizeProvider(provider: unknown): string {
  return typeof provider === "string" ? provider.trim().toLowerCase() : "";
}

/** True when the stored key belongs to the same provider + endpoint as the target. */
export function isSameLLMTarget(
  stored: Pick<AppSettings, "llm_provider" | "llm_base_url"> | null | undefined,
  target: { provider?: unknown; baseUrl?: string | null }
): boolean {
  if (!stored) return false;
  const storedProvider = normalizeProvider(stored.llm_provider);
  const targetProvider = normalizeProvider(target.provider);
  if (!storedProvider || storedProvider !== targetProvider) return false;
  if (targetProvider === "openai_compatible") {
    return normalizeUrl(stored.llm_base_url) === normalizeUrl(target.baseUrl);
  }
  return true;
}

/**
 * Returns the API key to use for `target`: the submitted key when one was typed, otherwise
 * the stored key only if it belongs to the same provider/endpoint, otherwise "".
 * Gemini can also use the Google key saved for sorting jobs.
 */
export function resolveStoredApiKey(args: {
  submittedKey: unknown;
  stored: Pick<AppSettings, "llm_provider" | "llm_base_url" | "llm_api_key" | "sorter_api_key"> | null | undefined;
  provider: unknown;
  baseUrl?: string | null;
}): string {
  const submitted = typeof args.submittedKey === "string" ? args.submittedKey.trim() : "";
  if (submitted) return submitted;
  if (isSameLLMTarget(args.stored, { provider: args.provider, baseUrl: args.baseUrl })) {
    const own = (args.stored?.llm_api_key || "").trim();
    if (own) return own;
  }
  return normalizeProvider(args.provider) === "gemini" ? (args.stored?.sorter_api_key || "").trim() : "";
}
