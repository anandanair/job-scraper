/**
 * Keyword matching between a new screening question and saved library answers.
 * Cheap and local: no embeddings. Used in the browser (suggestion chips) and on the
 * server (top matches go into the answer prompt).
 */

export interface MatchableEntry {
  id: string;
  question: string;
  notes?: string | null;
}

const STOPWORDS = new Set(
  `a an the and or but if of to in on at for with from by as is are was were be been being do does did
  have has had i me my we our you your they their it its this that these those there here what which who whom
  whose when where how can could would should will shall may might must please tell us describe explain give
  example share about any some more most much many very just also into than then so such not no yes own
  briefly specific specifically detail details answer question job role position company team work working`
    .split(/\s+/)
    .filter(Boolean),
);

/** Words that mean the same topic in screening questions, mapped to one canonical token. */
const SYNONYMS: Record<string, string> = {
  troubleshoot: "debug",
  troubleshooting: "debug",
  diagnose: "debug",
  diagnosed: "debug",
  bug: "debug",
  bugs: "debug",
  issue: "debug",
  issues: "debug",
  incident: "debug",
  incidents: "debug",
  outage: "debug",
  interested: "interest",
  interesting: "interest",
  excite: "interest",
  excited: "interest",
  excites: "interest",
  motivate: "interest",
  motivates: "interest",
  motivated: "interest",
  motivation: "interest",
  appeal: "interest",
  appeals: "interest",
  attracted: "interest",
  leaving: "leave",
  left: "leave",
  quit: "leave",
  disagreement: "conflict",
  disagree: "conflict",
  disagreed: "conflict",
  difficult: "challenge",
  hard: "challenge",
  hardest: "challenge",
  toughest: "challenge",
  tough: "challenge",
  challenging: "challenge",
  proud: "achievement",
  accomplishment: "achievement",
  accomplished: "achievement",
  customer: "client",
  customers: "client",
  clients: "client",
  user: "client",
  users: "client",
  compensation: "salary",
  pay: "salary",
  visa: "sponsorship",
  sponsor: "sponsorship",
  ai: "llm",
  ml: "llm",
  genai: "llm",
};

function stem(word: string): string {
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** Normalised topic tokens for a piece of text. Company names can be passed to ignore them. */
export function tokenize(text: string, ignore: string[] = []): Set<string> {
  const ignored = new Set(ignore.flatMap((c) => c.toLowerCase().split(/[^a-z0-9+#]+/)).filter(Boolean));
  const tokens = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9+#]+/)) {
    if (!raw || raw.length < 2 || STOPWORDS.has(raw) || ignored.has(raw)) continue;
    const mapped = SYNONYMS[raw] ?? stem(raw);
    if (!STOPWORDS.has(mapped)) tokens.add(SYNONYMS[mapped] ?? mapped);
  }
  return tokens;
}

/** Overlap score between 0 and 1 (cosine over token sets). */
export function similarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  a.forEach((t) => {
    if (b.has(t)) shared++;
  });
  return shared / Math.sqrt(a.size * b.size);
}

export const MIN_MATCH_SCORE = 0.34;

/**
 * Ranks saved entries by how closely their question matches `question`.
 * The entry's notes count a little, so a saved "debugging story" can match by content too.
 */
export function rankLibraryMatches<T extends MatchableEntry>(
  question: string,
  entries: T[],
  options: { limit?: number; excludeIds?: (string | null | undefined)[]; ignoreWords?: string[] } = {},
): { entry: T; score: number }[] {
  const { limit = 3, excludeIds = [], ignoreWords = [] } = options;
  const q = tokenize(question, ignoreWords);
  if (!q.size) return [];
  const excluded = new Set(excludeIds.filter(Boolean));
  return entries
    .filter((e) => !excluded.has(e.id))
    .map((entry) => {
      const byQuestion = similarity(q, tokenize(entry.question, ignoreWords));
      const byNotes = entry.notes ? similarity(q, tokenize(entry.notes, ignoreWords)) * 0.5 : 0;
      return { entry, score: Math.max(byQuestion, byNotes) };
    })
    .filter((m) => m.score >= MIN_MATCH_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
