import type { PlanSourceId } from "@/lib/plan/types";
import { countsLine } from "@/lib/queue/progress";
import { siteOf } from "@/lib/queue/sites";
import type { QueueRow, QueueSource } from "@/lib/queue/types";
import { FIRST_RUN_SITE_LABELS } from "@/lib/setup/firstRunProgress";
import { demoUuid, seededRandom, type DemoClock } from "./clock";
import { directionOf, type DemoJobRow } from "./jobs";

/**
 * Two weeks of the demo's job queue: every job on the list or in Maybe, and the ones that were left
 * out or still wait. The daily report, the status line, the run history and "How your searches did"
 * are all worked out from it.
 */

const HOUR_MS = 3_600_000;
const DAYS = 14;
const PLAN_VERSION = 2;

const COMPANIES = [
  "Alderway", "Bluefin Retail", "Cobaltine", "Dovetail Bank", "Eastlight", "Fathomworks", "Graniteside", "Heronsgate",
  "Inkwell Media", "Jadeport", "Kitefall", "Lowtide Travel", "Marblehead", "Northloop", "Opaline", "Paperbark",
];

/** Jobs that were read and left out: the title and what was missing most. */
const LEFT_OUT: [title: string, reason: string][] = [
  ["Frontend Developer (Angular)", "You have only part of the skills it asks for"],
  ["Backend Engineer, Payments", "Not quite one of the kinds of work you want"],
  ["Junior Frontend Developer", "Not quite the level you want"],
  ["WordPress Developer", "The daily work is only partly what you want"],
  ["Principal UI Architect", "The level isn't quite yours"],
  ["React Native Engineer", "Your experience is only a partial match"],
  ["Full Stack Engineer, Core Systems", "May break: No on-call work"],
  ["Frontend Engineer, 6-Month Contract", "Pays less than you want"],
  ["Product Engineer, Embedded Devices", "You have only part of the skills it asks for"],
  ["QA Automation Engineer", "Not quite one of the kinds of work you want"],
];

/** Jobs that wait: the title, how promising it looks and how well the place fits. */
const WAITING: [title: string, titleScore: number, placeFit: number, location: string][] = [
  ["Senior Frontend Engineer, Growth", 0.93, 0.95, "Singapore"],
  ["UI Engineer, Design Platform", 0.86, 0.9, "Singapore"],
  ["Senior Product Engineer, Reporting", 0.81, 0.8, "Remote (APAC)"],
  ["Full Stack Engineer, Tools", 0.58, 0.9, "Singapore"],
  ["Web Developer", 0.49, 0.85, "Singapore"],
  ["Solutions Engineer", 0.22, 0.9, "Singapore"],
  ["Senior Frontend Engineer, Mobility", 0.9, 0.1, "Berlin, Germany"],
  ["Java Developer", 0.12, 0.8, "Singapore"],
];

const SEARCHED: QueueSource[] = ["linkedin", "linkedin", "linkedin", "careers_future", "careers_future", "remote_ok"];

export function buildQueue(clock: DemoClock, jobs: DemoJobRow[]): Record<string, unknown>[] {
  const rand = seededRandom(20261226);
  const now = clock.now.getTime();
  const rows: Record<string, unknown>[] = [];

  const add = (row: Partial<QueueRow> & Pick<QueueRow, "listing_id" | "source" | "title" | "found_at" | "status">) => {
    const found = Date.parse(row.found_at);
    const read = row.status !== "waiting";
    const direction = directionOf(row.title);
    const words = (row.source === "remote_ok" ? direction.remoteTags : direction.terms).map((word) => word.toLowerCase());
    const byWord = siteOf(row.source) !== "ats";
    const claimedAt = read ? new Date(Math.min(now, found + (2 + rand() * 20) * 60_000)).toISOString() : null;
    rows.push({
      id: demoUuid("queue", rows.length + 1),
      last_seen_at: row.found_at,
      posted_at: new Date(found - (2 + rand() * 40) * HOUR_MS).toISOString(),
      url: `https://careers.example.com/jobs/${row.listing_id}`,
      search_words: byWord ? [...new Set([words[Math.floor(rand() * words.length)], ...(rand() < 0.25 ? [words[0]] : [])])] : [],
      direction: byWord ? direction.id : null,
      title_score: Math.round((0.72 + rand() * 0.25) * 100) / 100,
      title_plan_version: PLAN_VERSION,
      place_fit: Math.round((0.7 + rand() * 0.3) * 100) / 100,
      score: null,
      reason: null,
      sorter: row.score != null ? "main" : null,
      plan_version: row.score != null ? PLAN_VERSION : null,
      claimed_at: claimedAt,
      // RemoteOK and company pages send the text along with the list, so no page is opened there.
      read_at: row.source === "linkedin" || row.source === "careers_future" ? claimedAt : null,
      tries: 0,
      random_pick: false,
      ...row,
    });
  };

  for (const job of jobs) {
    const foundAt = String(job.scraped_at);
    // A job without a score was added by hand, so no site showed it.
    if (job.total_score == null || Date.parse(foundAt) < Date.parse(clock.dayAt(DAYS - 1, 0))) continue;
    add({
      listing_id: job.job_id,
      source: job.provider as QueueSource,
      title: job.job_title,
      company: job.company,
      location: job.location as string,
      url: job.application_url as string,
      found_at: foundAt,
      status: job.job_state === "maybe" ? "maybe" : "good",
      score: job.total_score as number,
      reason: (job.maybe_reason as string | null) ?? null,
    });
  }

  let company = 0;
  for (let day = 0; day < DAYS; day++) {
    const foundAt = () => (day === 0 ? clock.today(0.05 + rand() * 0.75) : clock.dayAt(day, 7 + rand() * 13));
    const base = (n: number) => ({
      listing_id: `demo-q-${day}-${n}`,
      source: SEARCHED[(day + n) % SEARCHED.length],
      company: COMPANIES[company++ % COMPANIES.length],
      location: "Singapore",
      found_at: foundAt(),
    });
    for (let n = 0; n < 6; n++) {
      const [title, reason] = LEFT_OUT[(day * 3 + n) % LEFT_OUT.length];
      const test = n === 5 && day % 3 === 1;
      add({ ...base(n), title, status: "no", score: Math.round(28 + rand() * 30), reason, title_score: test ? 0.24 : 0.41 + Math.round(rand() * 40) / 100, random_pick: test });
    }
    if (day % 2 === 1) add({ ...base(6), title: "Senior React Developer", status: "closed" });
    if (day % 5 === 3) add({ ...base(7), title: "Frontend Engineer, Checkout", status: "failed", reason: "The page couldn't be read", tries: 3 });
    // The promising ones are read within a few days. The rest wait until their two weeks are over.
    WAITING.filter(([, titleScore, placeFit]) => day < 4 || titleScore < 0.7 || placeFit < 0.3).forEach(([title, titleScore, placeFit, location], n) =>
      add({ ...base(10 + n), title, location, status: "waiting", title_score: titleScore, place_fit: placeFit })
    );
  }
  return rows;
}

const SITES: PlanSourceId[] = ["linkedin", "careers_future", "remote_ok", "ats"];
/** Said on one day, so the demo shows what a problem looks like. */
const SLOW_DAY = 3;
const SLOWED_DOWN = "LinkedIn asked us to slow down, so we stopped there early. The jobs waiting there are read next time.";

/** The runs that did it, newest first: each has the jobs taken or found since the one before. */
export function buildVisits(clock: DemoClock, queue: Record<string, unknown>[]) {
  const earlier = Array.from({ length: DAYS - 1 }, (_, i) => DAYS - 1 - i).flatMap((day) => [
    { at: clock.dayAt(day, 13), day },
    { at: clock.dayAt(day, 21), day },
  ]);
  const visits = [...earlier, { at: clock.today(0.4), day: 0 }, { at: clock.hoursAgo(0.4), day: 0 }].sort((a, b) => a.at.localeCompare(b.at));

  return visits
    .map(({ at, day }, i) => {
      const from = i === 0 ? "" : visits[i - 1].at;
      const to = i === visits.length - 1 ? clock.iso() : at;
      const within = (time: unknown) => typeof time === "string" && time > from && time <= to;
      const count = (site?: PlanSourceId) => {
        const rows = site ? queue.filter((r) => siteOf(r.source as QueueSource) === site) : queue;
        const taken = rows.filter((r) => within(r.claimed_at));
        const of = (...statuses: string[]) => taken.filter((r) => statuses.includes(String(r.status))).length;
        return { found: rows.filter((r) => within(r.found_at)).length, checked: of("good", "maybe", "no"), good: of("good"), maybe: of("maybe"), failed: of("failed") };
      };
      const counts = count();
      const problems = day === SLOW_DAY && at === clock.dayAt(SLOW_DAY, 21) ? [SLOWED_DOWN] : [];
      const seconds = Math.round(Math.min(1200, 60 + counts.checked * 35, (clock.now.getTime() - Date.parse(at)) / 1000));
      const items = queue
        .filter((r) => within(r.claimed_at) && (r.status === "good" || r.status === "maybe"))
        .sort((a, b) => String(b.claimed_at).localeCompare(String(a.claimed_at)))
        .map((r) => ({ id: r.listing_id, title: r.title, company: r.company, state: "done", score: r.score, note: r.status === "maybe" ? `Maybe: ${r.reason}` : null }));
      const sites = SITES.map((id) => ({ id, label: FIRST_RUN_SITE_LABELS[id], state: "done", found: count(id).found, searchesLeft: 0, pagesLeft: 0, summary: countsLine(count(id)) }));
      return {
        hoursAgo: (clock.now.getTime() - Date.parse(at)) / HOUR_MS,
        seconds,
        summary: [countsLine(counts), ...problems].join(" "),
        metrics: {
          visit: { ...counts, problems, sorterProblem: null },
          progress: { kind: "step", done: counts.checked, total: 0, failed: counts.failed, current: null, items, etaAt: null, sites, updatedAt: at },
        },
      };
    })
    .reverse();
}
