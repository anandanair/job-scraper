import { PLAN_LIMITS } from "../types";
import { cleanBlock, cleanList, cleanText, record, sanitizePlan } from "../validate";
import {
  basicsFromPlan,
  type Interview,
  type InterviewAnswer,
  type InterviewQuestion,
  type InterviewRecap,
  type InterviewTurn,
  type NextStep,
  type PlanBasics,
} from "./types";

/** Questions in a row before the AI has to sum up. */
export const MAX_QUESTIONS = 20;
/** Questions about one requested change before the AI has to suggest something. */
export const MAX_FOLLOW_UPS = 3;
const MAX_OPTIONS = 5;

/** The screen always offers these itself. */
const BUILT_IN_OPTION = /^(no (strong )?preference|something else|other|none of (these|the above)|not sure)\b[^a-z]*$/i;

const isBlank = (a: InterviewAnswer) => a.choices.length === 0 && !a.text;

export function sanitizeQuestion(raw: unknown): InterviewQuestion | null {
  const q = record(raw);
  const text = cleanText(q.text, 300);
  if (!text) return null;
  const options = cleanList(q.options, 10, 160).filter((o) => !BUILT_IN_OPTION.test(o)).slice(0, MAX_OPTIONS);
  return {
    reaction: cleanText(q.reaction, 240),
    text,
    help: cleanText(q.help, 300),
    multiple: q.multiple === true && options.length > 1,
    options: options.length > 1 ? options : [],
  };
}

/** An answer to this question. Only options that were offered count; saying nothing is "no preference". */
export function sanitizeAnswer(raw: unknown, question: InterviewQuestion | null): InterviewAnswer {
  const a = record(raw);
  const given = cleanList(a.choices, 10, 160).filter((c) => question?.options.includes(c));
  const answer = {
    choices: question?.multiple ? given : given.slice(0, 1),
    text: cleanBlock(a.text, PLAN_LIMITS.request),
    skipped: false,
  };
  if (a.skipped === true || (question && isBlank(answer))) return { choices: [], text: "", skipped: true };
  return answer;
}

/** Two answers to one question say the same, in whatever order the options were picked. */
export const sameAnswer = (a: InterviewAnswer, b: InterviewAnswer): boolean =>
  a.skipped === b.skipped && a.text === b.text && a.choices.length === b.choices.length && a.choices.every((c) => b.choices.includes(c));

/**
 * The answer at this place can still be changed. In a conversation about a change, only what was
 * said since the last request can: the suggestion that came before it is already worked in.
 */
export function canChangeAnswer({ kind, turns, recap }: Pick<Interview, "kind" | "turns" | "recap">, at: number): boolean {
  if (!turns[at]?.question || !turns[at].answer) return false;
  return kind === "full" || (!recap && at > turns.findLastIndex((t) => !t.question));
}

/** The turns with another answer at this place. What came after it was based on the old answer, so it goes. */
export const changeAnswer = (turns: InterviewTurn[], at: number, answer: InterviewAnswer): InterviewTurn[] => [
  ...turns.slice(0, at),
  { ...turns[at], answer },
];

/** The turns without a question that is still waiting for an answer. */
export const withoutOpenQuestion = (turns: InterviewTurn[]): InterviewTurn[] =>
  turns.at(-1)?.question && !turns.at(-1)?.answer ? turns.slice(0, -1) : turns;

/** Something the user said by themselves. */
export const said = (text: string): InterviewTurn => ({ question: null, answer: { choices: [], text, skipped: false } });

export const ASK_MORE = "Please ask me more.";
export const askAbout = (topic: string): string => `Please ask me about: ${topic}`;

/** The question at this place is about a subject picked from the recap, so its answer leads back there. */
export function isPickedTopic(turns: InterviewTurn[], at: number): boolean {
  const before = turns[at - 1];
  return Boolean(before && !before.question && before.answer?.text.startsWith(askAbout("")));
}

export function sanitizeTurns(raw: unknown): InterviewTurn[] {
  return (Array.isArray(raw) ? raw : []).map((item) => {
    const t = record(item);
    const question = sanitizeQuestion(t.question);
    return { question, answer: t.answer ? sanitizeAnswer(t.answer, question) : null };
  });
}

export function sanitizeRecap(raw: unknown): InterviewRecap | null {
  const r = record(raw);
  const brief = cleanBlock(r.brief, PLAN_LIMITS.brief);
  return brief ? { brief, missing: cleanList(r.missing, 6), clashes: cleanList(r.clashes, 4, 300), companyMatters: r.companyMatters === true } : null;
}

export function sanitizeBasics(raw: unknown): PlanBasics {
  const b = record(raw);
  return basicsFromPlan(
    sanitizePlan({
      locations: b.place ? [{ ...record(b.place), workModes: b.workModes }] : [],
      jobTypes: b.jobTypes,
      salaryFloor: b.salaryFloor,
      workAuthorization: b.workAuthorization,
      languages: b.languages,
    })
  );
}

/** Questions since the user last said something by themselves, such as "ask me more". */
export function questionsInARow(turns: InterviewTurn[]): number {
  const lastNote = turns.findLastIndex((t) => !t.question);
  return turns.length - 1 - lastNote;
}

/** What the AI has to do now. It decides by itself, up to a limit. */
export const allowedStep = (turns: InterviewTurn[], wanted: NextStep, max = MAX_QUESTIONS): NextStep =>
  questionsInARow(turns) >= max ? "recap" : wanted;

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const isRepeated = (question: InterviewQuestion, turns: InterviewTurn[]): boolean =>
  turns.some((t) => t.question && plain(t.question.text) === plain(question.text));

/** The answer number an item came from is real, and the user did say something there. */
export function isBacked(from: unknown, turns: InterviewTurn[]): boolean {
  const answer = Number.isInteger(from) ? turns[(from as number) - 1]?.answer : null;
  return Boolean(answer && !answer.skipped && !isBlank(answer));
}

const answerText = (a: InterviewAnswer | null): string =>
  !a ? "(not answered)" : a.skipped ? "(no preference)" : [...a.choices, a.text && `"${a.text}"`].filter(Boolean).join("; ");

/** The conversation as numbered answers, for a prompt. */
export const transcript = (turns: InterviewTurn[]): string =>
  turns
    .map((t, i) => (t.question ? `A${i + 1}. Asked: ${t.question.text}\n    Answer: ${answerText(t.answer)}` : `A${i + 1}. They said: ${answerText(t.answer)}`))
    .join("\n") || "(nothing yet)";

/** The first JSON object in an AI answer, or null. */
export function parseJson(text: string): Record<string, unknown> | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const value = JSON.parse(match[0]);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}
