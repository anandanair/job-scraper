import { callLLM, validateLLMSettings } from "@/lib/llm/gateway";
import type { AppSettings } from "@/types";
import { googleSorter } from "./google";
import { mainAiSorter } from "./main-ai";
import { SorterError, type Sorter } from "./types";

export type SorterSettings = Partial<
  Pick<
    AppSettings,
    | "sorter_provider"
    | "sorter_api_key"
    | "llm_provider"
    | "llm_model"
    | "llm_api_key"
    | "llm_base_url"
    | "llm_request_delay_seconds"
  >
>;

/** The Google key for the sorter: its own, or the main one when the main AI is Gemini. */
export function sorterGoogleKey(settings: SorterSettings): string {
  const own = (settings.sorter_api_key ?? "").trim();
  if (own) return own;
  return settings.llm_provider?.trim().toLowerCase() === "gemini" ? (settings.llm_api_key ?? "").trim() : "";
}

/**
 * The sorter the user chose. Without a choice: Google when there is a key for it, otherwise the main AI.
 * A key check doesn't try again: it should report problems right away.
 */
export function loadSorter(settings: SorterSettings, { tryAgain = true }: { tryAgain?: boolean } = {}): Sorter {
  const googleKey = sorterGoogleKey(settings);
  if (settings.sorter_provider === "google" || (settings.sorter_provider !== "main" && googleKey)) {
    if (!googleKey) throw new SorterError("bad_key", "The fast sorter needs a Google Gemini key.");
    return googleSorter(googleKey, { tryAgain });
  }
  let main: ReturnType<typeof validateLLMSettings>;
  try {
    main = validateLLMSettings({
      provider: settings.llm_provider,
      model: settings.llm_model,
      apiKey: settings.llm_api_key,
      baseUrl: settings.llm_base_url,
    });
  } catch (err) {
    throw new SorterError("bad_key", (err as Error).message);
  }
  return mainAiSorter({ ...main, delayMs: (settings.llm_request_delay_seconds ?? 8) * 1000 }, tryAgain ? {} : { call: (o) => callLLM({ ...o, timeoutMs: 60_000 }, 1) });
}

export { personText, whereText } from "./person";
export { postQuestions } from "./questions";
export * from "./types";
