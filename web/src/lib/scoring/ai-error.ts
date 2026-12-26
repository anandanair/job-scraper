/** Why the main AI couldn't answer, in words people can act on. */
export function friendlyAiError(error: unknown): string {
  const text = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (/429|quota|rate limit|resource.?exhausted|too many requests/.test(text)) return "Your AI's limit is used up for now. Try again later.";
  if (/api key|401|403|unauthori[sz]ed|permission denied|invalid key/.test(text)) return "Your AI key was refused. Check it in Settings → AI.";
  if (/enotfound|econnrefused|etimedout|timeout|timed out|fetch failed|network|50[234]/.test(text)) return "Your AI can't be reached right now. Try again in a moment.";
  return "Your AI couldn't write this. Try again.";
}
