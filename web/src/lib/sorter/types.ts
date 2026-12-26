/**
 * The sorter answers fixed questions about jobs: how promising a title is, and how a post compares
 * with the person and their plan. It never writes text and never decides a score; code does.
 * There are two versions with the same answers: Google's decision model, and the main AI.
 */

export type SorterQuestion =
  | { kind: "yesno"; ask: string }
  /** Levels from worst to best. */
  | { kind: "scale"; ask: string; levels: string[] }
  /** Option key to what it means. */
  | { kind: "choice"; ask: string; options: Record<string, string> };

export type SorterAnswer =
  /** How likely "yes" is, 0 to 1. */
  | { kind: "yesno"; yes: number }
  /** Where it lands between the worst (0) and the best (1) level. */
  | { kind: "scale"; value: number }
  | { kind: "choice"; choice: string; odds: Record<string, number> };

export type SorterQuestions = Record<string, SorterQuestion>;
export type SorterAnswers = Record<string, SorterAnswer>;

export interface TitleCard {
  id: string;
  title: string;
  company?: string | null;
}

/** Where a job is, as its site writes it, e.g. "US Only". */
export interface PlaceCard {
  id: string;
  place: string;
}

export interface JobPost extends TitleCard {
  level?: string | null;
  description: string;
}

export type SorterErrorKind =
  /** Too much in the last minute, still after waiting. */
  | "minute_limit"
  /** Used up for today; `until` says when it starts again. */
  | "daily_limit"
  | "bad_key"
  /** The AI's safety filter refuses this one text. */
  | "blocked_text"
  | "unavailable"
  /** The answer is missing something or can't be read. */
  | "bad_answer";

export class SorterError extends Error {
  constructor(
    readonly kind: SorterErrorKind,
    message: string,
    readonly until: Date | null = null
  ) {
    super(message);
    this.name = "SorterError";
  }

  /** Only this job is the problem, so the others can go on. */
  get onlyThisJob(): boolean {
    return this.kind === "blocked_text" || this.kind === "bad_answer";
  }
}

/**
 * What got done. Jobs in neither map weren't tried, because the sorter had to stop: they wait and
 * nothing is decided about them.
 */
export interface SorterResult<T> {
  done: Map<string, T>;
  failed: Map<string, SorterError>;
  stopped: SorterError | null;
}

export interface Sorter {
  id: "google" | "main";
  /** How promising each title is, 0 to 1. */
  sortTitles(person: string, titles: TitleCard[]): Promise<SorterResult<number>>;
  /** How likely it is that the person can take a job in each place, 0 to 1. `where` comes from whereText. */
  sortPlaces(where: string, places: PlaceCard[]): Promise<SorterResult<number>>;
  checkPosts(person: string, posts: JobPost[], questions: SorterQuestions): Promise<SorterResult<SorterAnswers>>;
}
