import type { AppSettings } from "@/types";

/** Which AI sorts jobs, from settings as the browser sees them (keys are hidden). Same rule as loadSorter(). */

type Choice = Partial<
  Pick<AppSettings, "sorter_provider" | "sorter_api_key" | "sorter_api_key_set" | "llm_provider" | "llm_api_key" | "llm_api_key_set">
>;

export const hasOwnSorterKey = (s: Choice): boolean => Boolean(s.sorter_api_key?.trim() || (s.sorter_api_key !== null && s.sorter_api_key_set));

/** The main AI is Gemini, so its key works for the fast sorter too. */
export const canShareMainKey = (s: Choice): boolean =>
  s.llm_provider?.trim().toLowerCase() === "gemini" && Boolean(s.llm_api_key?.trim() || s.llm_api_key_set);

export function sorterInUse(settings: Choice): "google" | "main" {
  if (settings.sorter_provider) return settings.sorter_provider as "google" | "main";
  return hasOwnSorterKey(settings) || canShareMainKey(settings) ? "google" : "main";
}

/** The main AI sorts only because nobody chose: worth telling the user about the free Google key once. */
export const shouldOfferGoogle = (settings: Choice): boolean => !settings.sorter_provider && sorterInUse(settings) === "main";
