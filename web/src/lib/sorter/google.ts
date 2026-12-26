import { GoogleGenAI, type Decisions } from "@google/genai";
import { inBatches } from "./batches";
import { nextGoogleReset, readProviderError } from "./errors";
import { estimateTokens, GOOGLE_PACE, Pacer, realClock, type Clock } from "./pacing";
import { placeQuestion, postText, titleQuestion } from "./questions";
import { SorterError, type Sorter, type SorterAnswer, type SorterAnswers, type SorterQuestion, type SorterQuestions } from "./types";

/** Google's decision model. This is the only file that knows its format. */

const MODEL = "gemini-decision-2";
/** Titles or places. */
const CARDS_PER_REQUEST = 100;
const TIMEOUT_MS = 60_000;
/** Together a little over two minutes, so a limit per minute has passed by then. */
const LIMIT_WAITS_MS = [5_000, 10_000, 20_000, 40_000, 60_000];
const OUTAGE_WAITS_MS = [2_000, 6_000];

type Request = Decisions.CreateDecisionRequest;
type Response = Decisions.CreateDecisionResponse;
export type SendDecision = (request: Request) => Promise<Response>;

function toGoogle(question: SorterQuestion): Decisions.Question {
  if (question.kind === "yesno") return { type: "noul", instructions: question.ask };
  if (question.kind === "scale") return { type: "score", instructions: question.ask, criteria: question.levels };
  return { type: "choice", instructions: question.ask, criteria: question.options };
}

const isShare = (n: unknown): n is number => typeof n === "number" && n >= 0 && n <= 1;

/** Null when the answer is missing or isn't one of the possible ones. Never a guess. */
function fromGoogle(question: SorterQuestion, answer: Decisions.Answer | undefined): SorterAnswer | null {
  if (question.kind === "yesno") return answer?.type === "noul" && isShare(answer.noul) ? { kind: "yesno", yes: answer.noul } : null;
  if (question.kind === "scale") {
    const value = answer?.type === "score" ? answer.score / (question.levels.length - 1) : null;
    return isShare(value) ? { kind: "scale", value } : null;
  }
  if (answer?.type !== "choice" || !Object.hasOwn(question.options, answer.choice)) return null;
  return { kind: "choice", choice: answer.choice, odds: { ...answer.probabilities } };
}

function sendWith(apiKey: string): SendDecision {
  // Without a version the library uses v1, where decisions don't exist yet (404).
  const client = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
  // Waiting and trying again happens below, where the limits are known.
  return (request) => client.decisions.create(request, { timeout_ms: TIMEOUT_MS, retries: { strategy: "none" } });
}

/** The limits count for the whole Google project, so everything in this process shares them. */
const sharedPacer = new Pacer(GOOGLE_PACE);

export function googleSorter(
  apiKey: string,
  {
    send = sendWith(apiKey),
    pacer = sharedPacer,
    clock = realClock,
    tryAgain = true,
  }: { send?: SendDecision; pacer?: Pacer; clock?: Clock; tryAgain?: boolean } = {}
): Sorter {
  async function ask(input: string, questions: SorterQuestions): Promise<Record<string, SorterAnswer | null>> {
    const request: Request = {
      model: MODEL,
      input,
      questions: Object.fromEntries(Object.entries(questions).map(([key, question]) => [key, toGoogle(question)])),
    };
    const tokens = estimateTokens(input + JSON.stringify(request.questions));
    let limitWaits = 0;
    let outageWaits = 0;
    for (;;) {
      const settle = await pacer.take(tokens);
      let response: Response;
      try {
        response = await send(request);
      } catch (err) {
        const { error, retry, limitNamed } = readProviderError(err, { google: true, now: new Date(clock.now()) });
        const isLimit = error.kind === "minute_limit";
        const wait = !retry || !tryAgain ? undefined : isLimit ? LIMIT_WAITS_MS[limitWaits++] : OUTAGE_WAITS_MS[outageWaits++];
        if (wait !== undefined) {
          await clock.sleep(wait + Math.random() * 1000);
          continue;
        }
        // Google doesn't always say which limit it was. After two minutes it can't be the one per minute.
        if (isLimit && !limitNamed && tryAgain) throw new SorterError("daily_limit", error.message, nextGoogleReset(new Date(clock.now())));
        throw error;
      }
      settle(response.usage?.total_input_tokens ?? 0);
      if (response.prompt_feedback?.block_reason) {
        throw new SorterError("blocked_text", response.prompt_feedback.block_reason_message || "Google's safety filter refused this text.");
      }
      if (!response.answers) throw new SorterError("bad_answer", "Google sent no answers.");
      const { answers } = response;
      return Object.fromEntries(Object.entries(questions).map(([key, question]) => [key, fromGoogle(question, answers[key])]));
    }
  }

  /** One yes/no question about each card, many cards per request. */
  const rate = <C extends { id: string }>(input: string, cards: C[], question: (card: C) => SorterQuestion) =>
    inBatches(cards, CARDS_PER_REQUEST, async (batch) => {
      const answers = await ask(input, Object.fromEntries(batch.map((card, i) => [`t${i + 1}`, question(card)])));
      const done = new Map<string, number>();
      batch.forEach(({ id }, i) => {
        const answer = answers[`t${i + 1}`];
        if (answer?.kind === "yesno") done.set(id, answer.yes);
      });
      if (done.size === 0) throw new SorterError("bad_answer", "None of Google's answers can be read.");
      return done;
    });

  return {
    id: "google",
    sortTitles: (person, titles) => rate(person, titles, titleQuestion),
    sortPlaces: (where, places) => rate(where, places, placeQuestion),
    checkPosts: (person, posts, questions) =>
      inBatches(posts, 1, async ([post]) => {
        const answers = await ask(`${person}\n\n${postText(post)}`, questions);
        const missing = Object.keys(questions).filter((key) => !answers[key]);
        if (missing.length) throw new SorterError("bad_answer", `No usable answer to: ${missing.join(", ")}`);
        return new Map([[post.id, answers as SorterAnswers]]);
      }),
  };
}
