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
import type { LinkedInBlockInfo } from "@/lib/scraper/types";
import { loadSorter, personText, postQuestions, SorterError, type Sorter, type SorterQuestions, type SorterSettings } from "@/lib/sorter";
import type { Resume } from "@/types";
import { findCareersFuture, findCompanyPages, findLinkedIn, findRemoteOk, remoteOkLists, type FindContext, type FindResult } from "./find";
import { linkedInLimitFor, noteLinkedInPushBack } from "./linkedin-limit";
import { pickNext } from "./next";
import { amountDue, dailyGoals, EASY_POSTS, LINKEDIN_POSTS, LINKEDIN_WORDS, TEXTS_PER_VISIT } from "./pace";
import { readPost } from "./read";
import { SITE_SOURCES } from "./sites";
import { sortWaiting } from "./sort";
import { getSorterPause, pauseSorter } from "./sorter-pause";
import { claimJob, countToday, failJob, finishJob, listWaiting, recheckOldResults, releaseJob, savePost, tidyQueue } from "./store";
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
/** The main AI is asked about this many posts at once, because it may allow few requests a day. */
const POSTS_AT_ONCE = { google: 1, main: 5 };

export interface VisitOptions {
  /** The user asked for it: do as much as a visit may, whatever the hour. */
  hurry?: boolean;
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
  /** What didn't work, in plain words. */
  problems: string[];
}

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
    resume,
  };
}

class Visit {
  private readonly summary: VisitSummary = { searches: {}, sorted: 0, wrongPlace: 0, reads: {}, problems: [] };
  private readonly now: () => Date;
  private readonly hurry: boolean;
  private readonly startedAt: number;
  /** Midnight in the user's time zone. */
  private readonly dayStart: number;
  private readonly hour: number;
  private readonly day: string;
  private readonly sites: PlanSourceId[];
  private readonly find: FindContext;
  /** Null when no title or post can be checked in this visit. */
  private sorter: Sorter | null = null;
  /** LinkedIn told us to stop or slow down in this visit. */
  private linkedInDone = false;

  constructor(
    private readonly supabase: SupabaseClient,
    private readonly context: Context,
    private readonly options: VisitOptions
  ) {
    this.now = options.now ?? (() => new Date());
    this.hurry = options.hurry ?? false;
    const now = this.now();
    this.startedAt = now.getTime();
    this.dayStart = Date.parse(startOfTodayIso(context.timezone, now));
    const parts = getZonedParts(now, context.timezone);
    this.hour = parts.hour;
    this.day = [parts.year, parts.month, parts.day].map((n) => String(n).padStart(2, "0")).join("-");
    this.sites = context.settings.scrapingSources as PlanSourceId[];
    this.find = { supabase, plan: context.plan };
  }

  async run(): Promise<VisitSummary> {
    await tidyQueue(this.supabase, this.now());
    await recheckOldResults(this.supabase, this.context.planVersion);
    await this.searchEasySites();
    if (this.sites.includes("linkedin")) await this.searchLinkedIn();
    await this.sort();
    for (const site of this.sites) if (site !== "linkedin") await this.readEasySite(site);
    if (this.sites.includes("linkedin")) await this.readLinkedIn();
    return this.summary;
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
        return due.length ? findCareersFuture(this.find, due, settings.careersFutureConfig) : null;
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
      const result = this.timeLeft ? await search[site]?.() : null;
      if (result) this.summary.searches[site] = result;
    }
  }

  private async searchLinkedIn(): Promise<void> {
    const { plan, settings } = this.context;
    const runs = await this.termRuns("linkedin");
    const { due, ran } = wordsDueToday(plan, runs, this.dayStart);
    const words = due.slice(0, amountDue({ ...LINKEDIN_WORDS, done: ran, hour: this.hour, hurry: this.hurry }));
    if (words.length === 0) return;

    const { linkedinConfig: config } = settings;
    const lookbacks = Object.fromEntries(
      words.map((word) => [word.toLowerCase(), lookbackFor(config.jobPostingDate, runs.get(word.toLowerCase()), this.now().getTime())])
    );
    await linkedInLimitFor(this.supabase, this.day); // starts the day, so that a push back counts for today
    const result = await this.onLinkedIn((guard) => findLinkedIn(this.find, words, { config, lookbacks, guard }));
    if (result) this.summary.searches.linkedin = result;
  }

  /** Runs `work` against LinkedIn, within its pause, and remembers when LinkedIn pushed back. */
  private async onLinkedIn<T>(work: (guard: LinkedInRunGuard) => Promise<T>): Promise<T | null> {
    let slowed = false;
    const { value, blocked } = await withLinkedInPause(
      this.supabase,
      undefined,
      async (guard) => {
        try {
          return await work(guard);
        } finally {
          slowed = guard.slowed || guard.stopped !== null;
        }
      },
      LINKEDIN_WAIT_MS
    );
    if (slowed) await noteLinkedInPushBack(this.supabase);
    if (slowed || blocked) this.linkedInDone = true;
    if (blocked) this.noteBlock(blocked);
    return value;
  }

  private noteBlock({ message }: LinkedInBlockInfo): void {
    if (!this.summary.problems.includes(message)) this.summary.problems.push(message);
  }

  // ---- Sorting ----

  private async sort(): Promise<void> {
    let sorter: Sorter;
    try {
      sorter = (this.options.makeSorter ?? loadSorter)(this.context.sorterSettings);
    } catch (err) {
      if (!(err instanceof SorterError)) throw err;
      this.summary.problems.push(`Jobs can't be sorted: ${err.message}`);
      return;
    }
    const pause = this.hurry ? null : await getSorterPause(this.supabase, sorter.id, this.now());
    if (pause) {
      this.summary.problems.push("The AI's daily limit is used up. Jobs wait until it starts again.");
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
    this.summary.problems.push(`The AI that sorts jobs stopped, so the rest waits: ${error.message}`);
  }

  // ---- Reading ----

  private async readEasySite(site: PlanSourceId): Promise<void> {
    const { taken } = await this.today(site);
    const left = Math.min(EASY_POSTS.visit, EASY_POSTS.perDay - taken);
    if (left > 0) await this.read(site, { jobs: left });
  }

  private async readLinkedIn(): Promise<void> {
    // Jobs whose text is here need nothing from LinkedIn.
    await this.read("linkedin", { jobs: TEXTS_PER_VISIT, only: "texts" });
    if (this.linkedInDone || !this.sorter || !this.timeLeft) return;

    const waiting = (await this.waiting("linkedin")).filter((job) => !job.hasText);
    if (waiting.length === 0) return;
    const [perDay, { opened }] = await Promise.all([linkedInLimitFor(this.supabase, this.day), this.today("linkedin")]);
    const jobs = amountDue({ perDay, ...LINKEDIN_POSTS, done: opened, hour: this.hour, hurry: this.hurry });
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
    const { plan, resume, settings } = this.context;
    const goal = dailyGoals(this.sites).get(site)!;
    const priorities = new Map(enabledDirections(plan).map((d) => [d.id, d.priority] as const));
    const today = await this.today(site);
    let candidates = (await this.waiting(site)).filter((job) => !only || job.hasText === (only === "texts"));
    if (candidates.length === 0) return;

    const count = (this.summary.reads[site] ??= { opened: 0, good: 0, maybe: 0, no: 0, closed: 0, failed: 0, putBack: 0 });
    const goodBefore = count.good;
    const person = personText(resume, plan);
    const questions = postQuestions(plan);
    const batchSize = POSTS_AT_ONCE[this.sorter.id];
    let batch: ClaimedJob[] = [];

    for (let left = jobs; left > 0 && this.sorter && this.timeLeft && !guard?.stopped && !guard?.slowed; ) {
      const next = pickNext(candidates, {
        reads: today.byDirection,
        priorities,
        goalReached: today.good + count.good - goodBefore >= goal,
        random: this.options.random,
      });
      if (!next) break;
      candidates = candidates.filter((job) => job.id !== next.job.id);
      const job = await claimJob(this.supabase, next.job, this.now(), next.randomPick);
      if (!job) continue; // another computer was faster
      left--;
      today.byDirection.set(job.direction, (today.byDirection.get(job.direction) ?? 0) + 1);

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
          await failJob(this.supabase, job, result.reason, this.now());
          continue;
        }
        await savePost(this.supabase, job, result.post);
        job.post = result.post;
      }
      batch.push(job);
      if (batch.length >= batchSize) {
        await this.check(batch, person, questions, count);
        batch = [];
      }
    }
    if (batch.length > 0) await this.check(batch, person, questions, count);
  }

  /** Compares jobs with the plan and stores the results. Jobs that weren't checked are put back. */
  private async check(jobs: ClaimedJob[], person: string, questions: SorterQuestions, count: SiteReads): Promise<void> {
    const { plan, planVersion } = this.context;
    const sorter = this.sorter!;
    const posts = jobs.map((job) => ({
      id: job.id,
      title: job.post?.job_title || job.title,
      company: job.post?.company ?? job.company,
      level: job.post?.level,
      description: job.post?.description ?? "",
    }));
    const { done, failed, stopped } = await sorter.checkPosts(person, posts, questions);
    for (const job of jobs) {
      const answers = done.get(job.id);
      const error = failed.get(job.id);
      if (answers) {
        const { verdict, reason, total_score: score } = scoreFromAnswers(plan, answers, job.post!, { sorter: sorter.id, planVersion });
        count[verdict]++;
        await finishJob(this.supabase, job, { status: verdict, score, reason, answers, sorter: sorter.id, planVersion });
      } else if (error) {
        count.failed++;
        await failJob(this.supabase, job, `Couldn't be checked: ${error.message}`, this.now());
      } else {
        count.putBack++;
        await releaseJob(this.supabase, job);
      }
    }
    if (stopped) await this.sorterStopped(stopped);
  }
}
