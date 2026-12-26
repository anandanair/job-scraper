import type { ActivityItem, StepProgress } from "@/lib/activity/stepProgress";
import { RUN_ITEMS_MAX } from "@/lib/activity/stepProgress";
import type { PlanSourceId } from "@/lib/plan/types";
import type { JobScore } from "@/lib/scoring/from-answers";
import { FIRST_RUN_SITE_LABELS, type FirstRunProgress, type SiteProgress } from "@/lib/setup/firstRunProgress";

/** What a visit has done so far, for Live activity, the run history and the first search's screen. */
export interface VisitCounts {
  /** New jobs put in the queue. */
  found: number;
  /** Jobs compared with the plan. */
  checked: number;
  good: number;
  maybe: number;
  /** Jobs that couldn't be read or checked. */
  failed: number;
}

export interface VisitProgress extends VisitCounts {
  sites: SiteProgress[];
  /** The job being read now. */
  current: ActivityItem | null;
  /** Good and maybe jobs, newest first. */
  items: ActivityItem[];
  /** Jobs this visit reads at most, when that is known beforehand. */
  planned: number;
  /** About when the visit is finished. */
  etaAt: string | null;
}

const noCounts = (): VisitCounts => ({ found: 0, checked: 0, good: 0, maybe: 0, failed: 0 });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "53 new jobs, 10 checked: 3 good, 2 maybe." */
export function countsLine({ found, checked, good, maybe }: VisitCounts): string {
  const parts = [found > 0 ? plural(found, "new job", "new jobs") : "No new jobs"];
  if (checked > 0) parts.push(`${checked} checked: ${good} good, ${maybe} maybe`);
  return `${parts.join(", ")}.`;
}

/** Follows one visit and publishes every change. */
export class VisitTracker {
  private readonly sites = new Map<PlanSourceId, { progress: SiteProgress; counts: VisitCounts }>();
  private items: ActivityItem[] = [];
  private current: ActivityItem | null = null;
  private etaAt: string | null = null;

  constructor(
    sites: PlanSourceId[],
    private readonly planned: number,
    private readonly publish: (progress: VisitProgress) => void = () => {}
  ) {
    for (const id of sites) {
      const progress: SiteProgress = { id, label: FIRST_RUN_SITE_LABELS[id], state: "queued", found: 0, searchesLeft: 0, pagesLeft: 0 };
      this.sites.set(id, { progress, counts: noCounts() });
    }
    this.emit();
  }

  /** About when the visit is finished, worked out again as it goes on. */
  expect(etaAt: Date | null): void {
    this.etaAt = etaAt?.toISOString() ?? null;
    this.emit();
  }

  /** A site is being searched or read. */
  working(id: PlanSourceId, detail: string): void {
    this.change(id, { state: "searching", detail });
  }

  found(id: PlanSourceId, added: number): void {
    const site = this.sites.get(id);
    if (!site) return;
    site.counts.found += added;
    this.change(id, { found: site.counts.found });
  }

  reading(id: PlanSourceId, job: { listing_id: string; title: string; company: string | null }): void {
    this.current = { id: job.listing_id, title: job.title, company: job.company, state: "working" };
    this.working(id, `Reading "${job.title}"${job.company ? ` at ${job.company}` : ""}`);
  }

  checked(id: PlanSourceId, job: { listing_id: string; title: string; company: string | null }, score: JobScore): void {
    const site = this.sites.get(id);
    if (!site) return;
    site.counts.checked++;
    if (score.verdict !== "no") {
      site.counts[score.verdict]++;
      const note = score.verdict === "maybe" ? `Maybe: ${score.reason}` : null;
      this.items = [{ id: job.listing_id, title: job.title, company: job.company, state: "done" as const, score: score.total_score, note }, ...this.items].slice(0, RUN_ITEMS_MAX);
    }
    this.emit();
  }

  failed(id: PlanSourceId): void {
    const site = this.sites.get(id);
    if (site) site.counts.failed++;
  }

  slowedDown(id: PlanSourceId): void {
    this.change(id, { rateLimits: 1 });
  }

  /** The site is finished for this visit. `error` says why it stopped early. */
  done(id: PlanSourceId, error?: string): void {
    const site = this.sites.get(id);
    if (!site) return;
    this.current = null;
    const nothing = site.counts.found + site.counts.checked === 0;
    this.change(id, { state: error && nothing ? "failed" : "done", detail: null, summary: countsLine(site.counts), ...(error ? { error } : {}) });
  }

  snapshot(): VisitProgress {
    const all = [...this.sites.values()];
    const sum = (key: keyof VisitCounts) => all.reduce((n, { counts }) => n + counts[key], 0);
    return {
      found: sum("found"),
      checked: sum("checked"),
      good: sum("good"),
      maybe: sum("maybe"),
      failed: sum("failed"),
      sites: all.map(({ progress }) => ({ ...progress })),
      current: this.current,
      items: [...this.items],
      planned: this.planned,
      etaAt: this.etaAt,
    };
  }

  private change(id: PlanSourceId, changes: Partial<SiteProgress>): void {
    const site = this.sites.get(id);
    if (!site) return;
    Object.assign(site.progress, changes);
    this.emit();
  }

  private emit(): void {
    this.publish(this.snapshot());
  }
}

/** A visit as the run history stores it. */
export const stepProgress = (p: VisitProgress): StepProgress => ({
  kind: "step",
  done: p.checked,
  total: 0,
  failed: p.failed,
  current: p.current,
  items: p.items,
  etaAt: p.etaAt,
  sites: p.sites,
  updatedAt: new Date().toISOString(),
});

/** The first search after setup, as its own screen reads it. */
export const firstRunProgress = (p: VisitProgress, finished: boolean, scoringError: string | null = null): FirstRunProgress => ({
  phase: finished ? "done" : p.checked > 0 ? "scoring" : "searching",
  target: p.planned,
  saved: p.good + p.maybe,
  scored: p.checked,
  checked: p.checked,
  scoreFailed: p.failed,
  scoringError,
  etaAt: finished ? null : p.etaAt,
  updatedAt: new Date().toISOString(),
  sites: p.sites,
  items: p.items,
});
