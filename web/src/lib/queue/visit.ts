import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfTodayIso } from "@/lib/daily-limits";
import { lookbackFor, wordsDueToday, type TermRuns } from "@/lib/plan/rotation";
import { loadTermRuns } from "@/lib/plan/term-runs";
import { enabledDirections, type PlanSourceId, type SearchPlan } from "@/lib/plan/types";
import { getZonedParts, normalizeTimezone } from "@/lib/schedule-utils";
import { scoreFromAnswers } from "@/lib/scoring/from-answers";
import { withLinkedInPause } from "@/lib/scraper/linkedin-pause";
import type { LinkedInRunGuard } from "@/lib/scraper/linkedin-transport";
import { loadBaseResumeForScraper, loadScraperSettings, type LoadedScraperSettings } from "@/lib/scraper/supabase-utils";
import type { ScrapedJob } from "@/lib/scraper/types";
import { loadSorter, personText, postQuestions, SorterError, type Sorter, type SorterSettings } from "@/lib/sorter";
import type { Resume } from "@/types";
import { findCareersFuture, findCompanyPages, findLinkedIn, findRemoteOk, remoteOkLists, type FindContext, type FindResult } from "./find";
import { timeFor, type WorkLeft } from "./eta";
import { linkedInLimitFor, localDay, noteLinkedInPushBack } from "./linkedin-limit";
import { pickNext } from "./next";
import { dailyGoals, type Goals } from "./goals";
import { amountDue, EASY_POSTS, LINKEDIN_POSTS, LINKEDIN_WORDS, QUICK_POSTS, QUICK_WORDS, TEXTS_PER_VISIT, UNSCORED_PER_VISIT } from "./pace";
import { VisitTracker, type VisitProgress } from "./progress";
import { readPost } from "./read";
import { SITE_SOURCES } from "./sites";
import { sortWaiting } from "./sort";
import { getSorterPause, pauseSorter } from "./sorter-pause";
import { claimJob, countToday, failJob, finishJob, listWaiting, recheckOldResults, releaseJob, savePost, tidyQueue } from "./store";
import { clearOldMaybes, listUnscored, noteFailedScore, saveCheckedJob, saveScore } from "./to-jobs";
import type { ClaimedJob } from "./types";

/**
 * One visit: search a little, sort the new titles, read the most promising jobs and check them
 * against the plan. Everything is stored as it happens, so a visit can stop at any point and the
 * next one goes on. Only one runs at a time on a computer (system/pipeline-lock.ts).
 */

/** No new work after this, so a visit ends before the next one starts. */
const VISIT_MS = 45 * 60_000;
/** LinkedIn's "slow down" is waited out for 1, 2 and 4 minutes. After that the next visit tries again. */
const LINKEDIN_WAIT_MS = 8 * 60_000;
/** Between two job pages of the other sites. LinkedIn has its own, longer pause. */
const PAGE_PAUSE_MS = 1_500;
/** Why jobs were found but not read. Without a number, so the day's report tells it once. */
export const SLOWED_DOWN = "LinkedIn asked us to slow down, so we stopped there early. The jobs waiting there are read next time.";
/** The main AI is asked about this many posts at once, because it may allow few requests a day. */
const POSTS_AT_ONCE = { google: 1, main: 5 };

export interface VisitOptions {
  /** The user asked for it: do as much as a visit may, whatever the hour. */
  hurry?: boolean;
  /** The first search after setup: a few search words and jobs per site. */
  quick?: boolean;
  /** Straight after a quick visit. Leaves LinkedIn alone when there are other sites. */
  afterQuick?: boolean;
  onProgress?: (progress: VisitProgress) => void;
  now?: () => Date;
  random?: () => number;
  makeSorter?: (settings: SorterSettings) => Sorter;
}

export interface SiteReads {
  /** Pages opened. */
  opened: number;
  good: number;
  maybe: number;
  no: number;
  closed: number;
  failed: number;
  /** Put back, because LinkedIn or the sorter stopped. */
  putBack: number;
}

export interface VisitSummary {
  searches: Partial<Record<PlanSourceId, FindResult>>;
  sorted: number;
  wrongPlace: number;
  reads: Partial<Record<PlanSourceId, SiteReads>>;
  /** Jobs on the list that had no score yet. */
  scored: number;
  /** What didn't work, in plain words. */
  problems: string[];
  /** Why jobs couldn't be sorted or checked, when that happened. Also in `problems`. */
  sorterProblem: string | null;
  /** The same visit in counts, per site and in total. */
  progress: VisitProgress;
}

/** The visit found nothing new and checked nothing. */
export const didNothing = ({ progress, sorted, scored }: VisitSummary): boolean =>
  progress.found + progress.checked + progress.failed + sorted + scored === 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runVisit(supabase: SupabaseClient, options: VisitOptions = {}): Promise<VisitSummary> {
  return new Visit(supabase, await loadContext(supabase), options).run();
}

interface Context {
  settings: LoadedScraperSettings;
  plan: SearchPlan;
  /** 0 for old settings that aren't an approved plan yet. */
  planVersion: number;
  sorterSettings: SorterSettings;
  timezone: string;
  /** The daily numbers from Settings. */
  daily: Record<string, unknown> | null;
  resume: Resume | null;
}

async function loadContext(supabase: SupabaseClient): Promise<Context> {
  const [settings, row, resume] = await Promise.all([
    loadScraperSettings(supabase),
    supabase.from("app_settings").select("*").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    loadBaseResumeForScraper(supabase),
  ]);
  if (row.error || !row.data || !settings.plan) throw new Error(`Your settings can't be read${row.error ? ` (${row.error.message})` : ""}.`);
  return {
    settings,
    plan: settings.plan,
    planVersion: settings.planVersion ?? 0,
    sorterSettings: row.data as SorterSettings,
    timezone: normalizeTimezone((row.data as { schedule_timezone?: string | null }).schedule_timezone || "UTC"),
    daily: (row.data as { max_jobs_per_search?: Record<string, unknown> | null }).max_jobs_per_search ?? null,
    resume,
  };
}

class Visit {
  private readonly summary: Omit<VisitSummary, "progress"> = { searches: {}, sorted: 0, wrongPlace: 0, reads: {}, scored: 0, problems: [], sorterProblem: null };
  private readonly tracker: VisitTracker;
  private readonly quick: boolean;
  private readonly now: () => Date;
  private readonly hurry: boolean;
  private readonly startedAt: number;
  /** Midnight in the user's time zone. */
  private readonly dayStart: number;
  private readonly hour: number;
  private readonly day: string;
  private readonly sites: PlanSourceId[];
  private readonly goals: Goals;
  private readonly find: FindContext;
  /** Null when no title or post can be checked in this visit. */
  private sorter: Sorter | null = null;
  /** LinkedIn told us to stop or slow down in this visit. */
  private linkedInDone = false;
  private linkedInProblem: string | null = null;
  /** What this visit still has to do. A guess at first, for the time left. */
  private work: WorkLeft;

  constructor(
    private readonly supabase: SupabaseClient,
    private readonly context: Context,
    private readonly options: VisitOptions
  ) {
    this.now = options.now ?? (() => new Date());
    this.quick = options.quick ?? false;
    this.hurry = options.hurry ?? this.quick;
    const now = this.now();
    this.startedAt = now.getTime();
    this.dayStart = Date.parse(startOfTodayIso(context.timezone, now));
    this.hour = getZonedParts(now, context.timezone).hour;
    this.day = localDay(context.timezone, now);
    const sites = context.settings.scrapingSources as PlanSourceId[];
    // LinkedIn was just searched, and asking for more straight away makes it slow us down.
    this.sites = options.afterQuick && sites.length > 1 ? sites.filter((site) => site !== "linkedin") : sites;
    this.goals = dailyGoals(sites, context.daily);
    this.tracker = new VisitTracker(this.sites, this.quick ? this.sites.length * QUICK_POSTS : 0, options.onProgress);
    this.find = { supabase, plan: context.plan };
    const linkedIn = this.sites.includes("linkedin");
    const easy = this.sites.filter((site) => site !== "linkedin").length;
    this.work = {
      words: linkedIn ? LINKEDIN_WORDS.visit : 0,
      pages: !linkedIn ? 0 : this.quick ? QUICK_POSTS : this.hurry ? LINKEDIN_POSTS.behind : LINKEDIN_POSTS.visit,
      easySites: easy,
      easyJobs: easy * this.easyPerSite,
      sorting: true,
    };
  }

  private get easyPerSite(): number {
    return this.quick ? QUICK_POSTS : EASY_POSTS.visit;
  }

  /** Works out the time left again. `extraMs` is waiting that isn't part of the work. */
  private expect(changes: Partial<WorkLeft> = {}, extraMs = 0): void {
    this.work = { ...this.work, ...changes };
    this.tracker.expect(new Date(this.now().getTime() + timeFor(this.work, this.context.settings.linkedinConfig) + extraMs));
  }

  async run(): Promise<VisitSummary> {
    this.expect();
    await tidyQueue(this.supabase, this.now());
    await clearOldMaybes(this.supabase, this.now());
    await recheckOldResults(this.supabase, this.context.planVersion);
    await this.searchEasySites();
    if (this.sites.includes("linkedin")) await this.searchLinkedIn();
    await this.sort();
    await this.scoreList();
    // Without the sorter nothing is read.
    this.expect({ sorting: false, ...(this.sorter ? {} : { pages: 0, easyJobs: 0 }) });
    for (const site of this.sites) {
      if (site === "linkedin") continue;
      const others = this.work.easyJobs - this.easyPerSite;
      await this.readEasySite(site);
      this.expect({ easyJobs: Math.max(0, others) });
      this.tracker.done(site, this.summary.searches[site]?.unfinished.length ? "Not every search worked. They run again later." : undefined);
    }
    if (this.sites.includes("linkedin")) {
      await this.readLinkedIn();
      this.tracker.done("linkedin", this.linkedInProblem ?? undefined);
    }
    this.tracker.expect(null);
    return { ...this.summary, progress: this.tracker.snapshot() };
  }

  private get timeLeft(): boolean {
    return this.now().getTime() - this.startedAt < VISIT_MS;
  }

  private async termRuns(site: PlanSourceId): Promise<TermRuns> {
    const runs = await loadTermRuns(this.supabase, site);
    if (!runs) throw new Error("It isn't known which searches ran today, so nothing was searched.");
    return runs;
  }

  // ---- Searching ----

  private async searchEasySites(): Promise<void> {
    const notToday = (runs: TermRuns, names: string[]) => names.filter((name) => (runs.get(name.trim().toLowerCase()) ?? 0) < this.dayStart);
    const { plan, settings } = this.context;
    const search: Partial<Record<PlanSourceId, () => Promise<FindResult | null>>> = {
      careers_future: async () => {
        const { due } = wordsDueToday(plan, await this.termRuns("careers_future"), this.dayStart);
        return due.length ? findCareersFuture(this.find, this.quick ? due.slice(0, QUICK_WORDS) : due, settings.careersFutureConfig) : null;
      },
      remote_ok: async () => {
        const due = notToday(await this.termRuns("remote_ok"), [...remoteOkLists(plan).keys()]);
        return due.length ? findRemoteOk(this.find, due) : null;
      },
      ats: async () => {
        const due = notToday(await this.termRuns("ats"), plan.companies);
        return due.length ? findCompanyPages(this.find, due) : null;
      },
    };
    for (const site of this.sites) {
      if (site === "linkedin" || !this.timeLeft) continue;
      this.tracker.working(site, "Looking for new jobs");
      const result = await search[site]?.();
      this.expect({ easySites: Math.max(0, this.work.easySites - 1) });
      if (!result) continue;
      this.summary.searches[site] = result;
      this.tracker.found(site, result.added);
    }
  }

  private async searchLinkedIn(): Promise<void> {
    const { plan, settings } = this.context;
    const runs = await this.termRuns("linkedin");
    const { due, ran } = wordsDueToday(plan, runs, this.dayStart);
    // Someone who asks for jobs wants to see some: search a little, so that LinkedIn still lets us read.
    const behind = this.hurry ? LINKEDIN_WORDS.visit : LINKEDIN_WORDS.behind;
    const amount = amountDue({ ...LINKEDIN_WORDS, behind, done: ran, hour: this.hour, hurry: this.hurry });
    const words = due.slice(0, this.quick ? Math.min(amount, QUICK_WORDS) : amount);
    this.expect({ words: words.length });
    if (words.length === 0) return;
    this.tracker.working("linkedin", `Searching ${words.map((word) => `"${word}"`).join(", ")}`);

    const { linkedinConfig: config } = settings;
    const lookbacks = Object.fromEntries(
      words.map((word) => [word.toLowerCase(), lookbackFor(config.jobPostingDate, runs.get(word.toLowerCase()), this.now().getTime())])
    );
    await linkedInLimitFor(this.supabase, this.day); // starts the day, so that a push back counts for today
    const result = await this.onLinkedIn((guard) => findLinkedIn(this.find, words, { config, lookbacks, guard }));
    this.expect({ words: 0, ...(this.linkedInDone ? { pages: 0 } : {}) });
    if (!result) return;
    this.summary.searches.linkedin = result;
    this.tracker.found("linkedin", result.added);
  }

  /** Runs `work` against LinkedIn, within its pause, and remembers when LinkedIn pushed back. */
  private async onLinkedIn<T>(work: (guard: LinkedInRunGuard) => Promise<T>): Promise<T | null> {
    let slowed = false;
    const { value, blocked } = await withLinkedInPause(
      this.supabase,
      (event) => {
        if (event.kind !== "cooling_down") return;
        // The search or job it is at goes on after the wait. The rest is for the next visit.
        this.tracker.working("linkedin", "LinkedIn asked us to slow down, so this takes a little longer");
        this.expect({ words: Math.min(1, this.work.words), pages: 0 }, event.seconds * 1000);
      },
      async (guard) => {
        try {
          return await work(guard);
        } finally {
          slowed = guard.slowed || guard.stopped !== null;
        }
      },
      LINKEDIN_WAIT_MS
    );
    if (slowed) {
      await noteLinkedInPushBack(this.supabase);
      this.tracker.slowedDown("linkedin");
    }
    if (slowed || blocked) this.linkedInDone = true;
    if (blocked) this.noteLinkedIn(blocked.message);
    else if (slowed) this.noteLinkedIn(SLOWED_DOWN);
    return value;
  }

  private noteLinkedIn(message: string): void {
    this.linkedInProblem = message;
    if (!this.summary.problems.includes(message)) this.summary.problems.push(message);
  }

  // ---- Sorting ----

  private async sort(): Promise<void> {
    let sorter: Sorter;
    try {
      sorter = (this.options.makeSorter ?? loadSorter)(this.context.sorterSettings);
    } catch (err) {
      if (!(err instanceof SorterError)) throw err;
      this.noteSorter(`Jobs can't be sorted: ${err.message}`);
      return;
    }
    const pause = this.hurry ? null : await getSorterPause(this.supabase, sorter.id, this.now());
    if (pause) {
      this.noteSorter("The AI's daily limit is used up. Jobs wait until it starts again.");
      return;
    }
    this.sorter = sorter;
    const { plan, planVersion, resume } = this.context;
    const { sorted, wrongPlace, stopped } = await sortWaiting({ supabase: this.supabase, sorter, resume, plan, planVersion, now: this.now() });
    this.summary.sorted = sorted;
    this.summary.wrongPlace = wrongPlace;
    if (stopped) await this.sorterStopped(stopped);
  }

  /** Nothing is decided without the sorter: the jobs wait for a later visit. */
  private async sorterStopped(error: SorterError): Promise<void> {
    if (error.kind === "daily_limit" && this.sorter) await pauseSorter(this.supabase, this.sorter.id, error.until, this.now());
    this.sorter = null;
    this.noteSorter(`The AI that sorts jobs stopped, so the rest waits: ${error.message}`);
  }

  private noteSorter(problem: string): void {
    this.summary.sorterProblem = problem;
    this.summary.problems.push(problem);
  }

  // ---- Reading ----

  private async readEasySite(site: PlanSourceId): Promise<void> {
    const { taken } = await this.today(site);
    const left = Math.min(this.quick ? QUICK_POSTS : EASY_POSTS.visit, EASY_POSTS.perDay - taken);
    if (left > 0) await this.read(site, { jobs: left });
  }

  private async readLinkedIn(): Promise<void> {
    // Jobs whose text is here need nothing from LinkedIn.
    await this.read("linkedin", { jobs: TEXTS_PER_VISIT, only: "texts" });
    if (this.linkedInDone || !this.sorter || !this.timeLeft) return;

    const waiting = (await this.waiting("linkedin")).filter((job) => !job.hasText);
    if (waiting.length === 0) return this.expect({ pages: 0, easyJobs: 0 });
    const [perDay, { opened }] = await Promise.all([linkedInLimitFor(this.supabase, this.day), this.today("linkedin")]);
    const due = amountDue({ perDay, ...LINKEDIN_POSTS, done: opened, hour: this.hour, hurry: this.hurry });
    const jobs = this.quick ? Math.min(due, QUICK_POSTS) : due;
    this.expect({ pages: Math.min(jobs, waiting.length), easyJobs: 0 });
    if (jobs > 0) await this.onLinkedIn((guard) => this.read("linkedin", { jobs, only: "pages", guard }));
  }

  private today(site: PlanSourceId) {
    return countToday(this.supabase, SITE_SOURCES[site], this.context.timezone, this.now());
  }

  /** Sorted jobs of a site that can be read. */
  private async waiting(site: PlanSourceId) {
    const jobs = await listWaiting(this.supabase, SITE_SOURCES[site], this.now());
    return jobs.filter((job) => job.title_plan_version === this.context.planVersion);
  }

  /** Reads and checks up to `jobs` jobs of one site, the most promising first. */
  private async read(site: PlanSourceId, { jobs, only, guard }: { jobs: number; only?: "texts" | "pages"; guard?: LinkedInRunGuard }): Promise<void> {
    if (!this.sorter) return;
    const { plan, settings } = this.context;
    const goal = this.goals.get(site)!;
    const priorities = new Map(enabledDirections(plan).map((d) => [d.id, d.priority] as const));
    const today = await this.today(site);
    let candidates = (await this.waiting(site)).filter((job) => !only || job.hasText === (only === "texts"));
    if (candidates.length === 0) return;

    const count = (this.summary.reads[site] ??= { opened: 0, good: 0, maybe: 0, no: 0, closed: 0, failed: 0, putBack: 0 });
    const goodBefore = count.good;
    const batchSize = POSTS_AT_ONCE[this.sorter.id];
    let batch: ClaimedJob[] = [];
    // The sites after this one keep their guess.
    const easyLater = Math.max(0, this.work.easyJobs - (site === "linkedin" ? 0 : this.easyPerSite));

    for (let left = jobs; left > 0 && this.sorter && this.timeLeft && !guard?.stopped && !guard?.slowed; ) {
      const next = pickNext(candidates, {
        reads: today.byDirection,
        priorities,
        goalReached: today.good + count.good - goodBefore >= goal,
        random: this.options.random,
      });
      if (!next) break;
      const toRead = Math.min(left, candidates.length);
      this.expect(only === "pages" ? { pages: toRead } : { easyJobs: easyLater + toRead });
      candidates = candidates.filter((job) => job.id !== next.job.id);
      const job = await claimJob(this.supabase, next.job, this.now(), next.randomPick);
      if (!job) continue; // another computer was faster
      left--;
      today.byDirection.set(job.direction, (today.byDirection.get(job.direction) ?? 0) + 1);
      this.tracker.reading(site, job);

      if (!job.post) {
        if (site !== "linkedin" && count.opened > 0) await sleep(PAGE_PAUSE_MS);
        count.opened++;
        const result = await readPost(job, { linkedinConfig: settings.linkedinConfig, guard });
        if (result.kind === "stopped") {
          count.putBack++;
          await releaseJob(this.supabase, job);
          break;
        }
        if (result.kind === "gone") {
          count.closed++;
          await finishJob(this.supabase, job, { status: "closed" });
          continue;
        }
        if (result.kind === "failed") {
          count.failed++;
          this.tracker.failed(site);
          await failJob(this.supabase, job, result.reason, this.now());
          continue;
        }
        await savePost(this.supabase, job, result.post);
        job.post = result.post;
      }
      batch.push(job);
      if (batch.length >= batchSize) {
        await this.check(site, batch, count);
        batch = [];
      }
    }
    if (batch.length > 0) await this.check(site, batch, count);
  }

  /** Asks the sorter about posts. The answers of those that worked become scores. */
  private async ask(posts: { id: string; post: ScrapedJob }[]) {
    const { plan, planVersion, resume } = this.context;
    const sorter = this.sorter!;
    const cards = posts.map(({ id, post }) => ({
      id,
      title: post.job_title ?? "",
      company: post.company,
      level: post.level,
      description: post.description ?? "",
    }));
    const { done, failed, stopped } = await sorter.checkPosts(personText(resume, plan), cards, postQuestions(plan));
    if (stopped) await this.sorterStopped(stopped);
    return posts.map(({ id, post }) => {
      const answers = done.get(id) ?? null;
      return {
        answers,
        score: answers && scoreFromAnswers(plan, answers, post, { sorter: sorter.id, planVersion }),
        error: failed.get(id)?.message ?? null,
        sorter: sorter.id,
      };
    });
  }

  /** Compares jobs with the plan and stores the results. Jobs that weren't checked are put back. */
  private async check(site: PlanSourceId, jobs: ClaimedJob[], count: SiteReads): Promise<void> {
    const { planVersion } = this.context;
    const posts = jobs.map((job) => ({
      id: job.id,
      post: { ...job.post!, job_title: job.post!.job_title || job.title, company: job.post!.company ?? job.company },
    }));
    const results = await this.ask(posts);
    for (const [i, job] of jobs.entries()) {
      const { answers, score, error, sorter } = results[i];
      if (answers && score) {
        count[score.verdict]++;
        // First into the app: if the visit stops in between, the job is checked again and nothing is lost.
        await saveCheckedJob(this.supabase, posts[i].post, score, this.now());
        await finishJob(this.supabase, job, { status: score.verdict, score: score.total_score, reason: score.reason, answers, sorter, planVersion });
        this.tracker.checked(site, job, score);
      } else if (error) {
        count.failed++;
        this.tracker.failed(site);
        await failJob(this.supabase, job, `Couldn't be checked: ${error}`, this.now());
      } else {
        count.putBack++;
        await releaseJob(this.supabase, job);
      }
    }
  }

  /** Scores jobs that are on the list without one, such as an import while the sorter wasn't available. */
  private async scoreList(): Promise<void> {
    if (!this.sorter) return;
    const jobs = await listUnscored(this.supabase, UNSCORED_PER_VISIT);
    const batchSize = POSTS_AT_ONCE[this.sorter.id];
    for (let i = 0; i < jobs.length && this.sorter && this.timeLeft; i += batchSize) {
      const batch = jobs.slice(i, i + batchSize);
      const results = await this.ask(batch.map((post) => ({ id: String(post.job_id), post })));
      for (const [k, job] of batch.entries()) {
        const { score, error } = results[k];
        if (score) {
          await saveScore(this.supabase, String(job.job_id), score, this.now());
          this.summary.scored++;
        } else if (error) await noteFailedScore(this.supabase, job, error);
      }
    }
  }
}
