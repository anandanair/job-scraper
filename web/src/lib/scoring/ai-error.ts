import { SorterError } from "@/lib/sorter/types";

/** Why the AI couldn't answer, in words people can act on. */
export function friendlyAiError(error: unknown): string {
  const kind = error instanceof SorterError ? error.kind : null;
  const text = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (kind === "daily_limit" || kind === "minute_limit" || /429|quota|rate limit|resource.?exhausted|too many requests/.test(text)) return "Your AI's limit is used up for now. Try again later.";
  if (kind === "bad_key" || /api key|401|403|unauthori[sz]ed|permission denied|invalid key/.test(text)) return "Your AI key was refused. Check it in Settings → AI.";
  if (kind === "unavailable" || /enotfound|econnrefused|etimedout|timeout|timed out|fetch failed|network|50[234]/.test(text)) return "Your AI can't be reached right now. Try again in a moment.";
  return "Your AI couldn't answer. Try again.";
}
