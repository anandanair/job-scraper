import type { SupabaseClient } from "@supabase/supabase-js";
import { isJudgedSkip, type SightingStage, type SkipReason } from "./codes";
import { loadPriorSightings, sightingKey, type PriorSighting } from "./prior";

/** What a funnel knows about a listing when it decides on it. */
export interface SightingInput {
  listingId: string;
  source: string;
  /** The search term that found it ('' for sources without one, e.g. a company board). */
  query?: string | null;
  title?: string | null;
  company?: string | null;
  location?: string | null;
  url?: string | null;
  triageScore?: number | null;
}

export interface SightingEntry {
  listingId: string;
  source: string;
  query: string;
  title: string | null;
  company: string | null;
  location: string | null;
  url: string | null;
  stage: SightingStage;
  skipReason: SkipReason | null;
  skipDetail: string | null;
  matchedJobId: string | null;
  triageScore: number | null;
}

export interface ReasonCount {
  count: number;
  /** A few example titles, for the run report. */
  examples: string[];
}

export interface SourceFunnel {
  /** Distinct listings this run decided on (remembered skips included). */
  seen: number;
  saved: number;
  known: number;
  skipped: number;
  /** Skipped on an earlier run under the same settings, so not judged again. */
  remembered: number;
  reasons: Partial<Record<SkipReason, ReasonCount>>;
  queries: Record<string, { seen: number; saved: number; known: number; skipped: number }>;
}

export interface FunnelSummary {
  sources: Record<string, SourceFunnel>;
  totals: { seen: number; saved: number; known: number; skipped: number; remembered: number };
}

/** The approved plan a run searched with. */
export interface RecordedPlan {
  version: number;
  /** Direction id per search word (lowercase). */
  directions: Map<string, string>;
}

const STAGE_RANK: Record<SightingStage, number> = { saved: 3, known: 2, skipped: 1 };
const MAX_EXAMPLES = 3;
const WRITE_CHUNK = 200;

const clean = (v: string | null | undefined, max = 300): string | null => {
  const s = (v ?? "").toString().trim();
  return s ? s.slice(0, max) : null;
};

/** The stronger of two decisions about the same (listing, source, search): saved > known > skipped. */
function stronger(a: SightingEntry, b: SightingEntry): SightingEntry {
  if (STAGE_RANK[b.stage] !== STAGE_RANK[a.stage]) return STAGE_RANK[b.stage] > STAGE_RANK[a.stage] ? b : a;
  // Same stage: a real judgment beats "not judged" (e.g. daily cap), otherwise keep the latest.
  if (a.stage === "skipped" && isJudgedSkip(a.skipReason) && !isJudgedSkip(b.skipReason)) return a;
  return b;
}

/**
 * Collects what each funnel decided about every listing in one scrape run, then writes it to
 * job_sightings: a row the first time a (listing, source, search) is seen, and an update when a
 * previously skipped listing is judged again. Repeat sightings are only counted in the summary.
 */
export class SightingRecorder {
  readonly settingsFp: string;
  private readonly plan: RecordedPlan | null;
  private readonly entries = new Map<string, SightingEntry>();
  private readonly rememberedKeys = new Map<string, Set<string>>();
  private prior = new Map<string, PriorSighting>();
  private readonly priorByListing = new Map<string, PriorSighting[]>();
  /** Listing ids whose earlier rows have been looked up (found or not). */
  private readonly lookedUp = new Set<string>();

  constructor(settingsFp: string, plan: RecordedPlan | null = null) {
    this.settingsFp = settingsFp;
    this.plan = plan;
  }

  saved(input: SightingInput): void {
    this.add(input, "saved", null, null, null);
  }

  known(input: SightingInput, matchedJobId: string): void {
    this.add(input, "known", null, null, matchedJobId);
  }

  skip(input: SightingInput, reason: SkipReason, detail?: string | null): void {
    this.add(input, "skipped", reason, detail ?? null, null);
  }

  /** Earlier rows for listings in this run (see loadPriorSightings). Replaces any loaded before. */
  setPrior(prior: Map<string, PriorSighting>): void {
    this.prior = new Map();
    this.priorByListing.clear();
    this.addPrior(prior);
  }

  /** Adds earlier rows to the ones already known. */
  addPrior(prior: Map<string, PriorSighting>): void {
    for (const [key, p] of prior) {
      if (this.prior.has(key)) continue;
      this.prior.set(key, p);
      this.lookedUp.add(p.listingId);
      const listingKey = `${p.source}\u0000${p.listingId}`;
      const list = this.priorByListing.get(listingKey) ?? [];
      list.push(p);
      this.priorByListing.set(listingKey, list);
    }
  }

  /** Looks up earlier rows for these listing ids (skipping ids already looked up). */
  async loadPriorFor(supabase: SupabaseClient, listingIds: string[]): Promise<void> {
    const ids = [...new Set(listingIds.map((id) => String(id).trim()))].filter((id) => id && !this.lookedUp.has(id));
    if (ids.length === 0) return;
    const found = await loadPriorSightings(supabase, ids);
    for (const id of ids) this.lookedUp.add(id);
    this.addPrior(found);
  }

  /**
   * True when every earlier row for this listing is a skip for a real reason, made under the
   * same settings, so it needn't be judged again (decision 9). Not-judged skips never count.
   */
  isRememberedSkip(source: string, listingId: string): boolean {
    const rows = this.priorByListing.get(`${source}\u0000${listingId}`);
    if (!rows || rows.length === 0) return false;
    return rows.every((p) => p.stage === "skipped" && isJudgedSkip(p.skipReason) && p.settingsFp === this.settingsFp);
  }

  /** Counts a listing that was left alone because it is a remembered skip. */
  remembered(source: string, listingId: string): void {
    const set = this.rememberedKeys.get(source) ?? new Set<string>();
    set.add(listingId);
    this.rememberedKeys.set(source, set);
  }

  all(): SightingEntry[] {
    return [...this.entries.values()];
  }

  /** Listings skipped for a real reason this run: the pool the spot check samples from. */
  judgedSkips(): SightingEntry[] {
    const byListing = new Map<string, SightingEntry>();
    for (const e of this.entries.values()) {
      const key = `${e.source}\u0000${e.listingId}`;
      const current = byListing.get(key);
      if (!current || stronger(current, e) === e) byListing.set(key, e);
    }
    return [...byListing.values()].filter((e) => e.stage === "skipped" && isJudgedSkip(e.skipReason));
  }

  funnelSummary(): FunnelSummary {
    const sources: Record<string, SourceFunnel> = {};
    const totals = { seen: 0, saved: 0, known: 0, skipped: 0, remembered: 0 };
    const source = (name: string): SourceFunnel =>
      (sources[name] ??= { seen: 0, saved: 0, known: 0, skipped: 0, remembered: 0, reasons: {}, queries: {} });

    // One decision per listing (its strongest across searches) for the stage counts.
    const byListing = new Map<string, SightingEntry>();
    for (const e of this.entries.values()) {
      const key = `${e.source}\u0000${e.listingId}`;
      const current = byListing.get(key);
      byListing.set(key, current ? stronger(current, e) : e);

      const q = (source(e.source).queries[e.query] ??= { seen: 0, saved: 0, known: 0, skipped: 0 });
      q.seen++;
      q[e.stage]++;
    }
    for (const e of byListing.values()) {
      const s = source(e.source);
      s.seen++;
      s[e.stage]++;
      totals.seen++;
      totals[e.stage]++;
      if (e.stage === "skipped" && e.skipReason) {
        const r = (s.reasons[e.skipReason] ??= { count: 0, examples: [] });
        r.count++;
        if (e.title && r.examples.length < MAX_EXAMPLES && !r.examples.includes(e.title)) r.examples.push(e.title);
      }
    }
    for (const [name, ids] of this.rememberedKeys) {
      const s = source(name);
      s.remembered += ids.size;
      s.seen += ids.size;
      totals.remembered += ids.size;
      totals.seen += ids.size;
    }
    return { sources, totals };
  }

  /**
   * Rows to insert (first sighting of a key) and to update (a skipped key judged again, or
   * judged under different settings). Everything else is a repeat and is not written.
   */
  plannedWrites(): { inserts: SightingEntry[]; updates: SightingEntry[] } {
    const inserts: SightingEntry[] = [];
    const updates: SightingEntry[] = [];
    for (const [key, e] of this.entries) {
      const p = this.prior.get(key);
      if (!p) inserts.push(e);
      else if (
        p.stage === "skipped" &&
        (e.stage !== "skipped" || e.skipReason !== p.skipReason || p.settingsFp !== this.settingsFp)
      ) {
        updates.push(e);
      }
    }
    return { inserts, updates };
  }

  /** Writes this run's sightings. Never throws: measuring must not break a scrape. */
  async flush(supabase: SupabaseClient, runId: string | null): Promise<{ inserted: number; updated: number }> {
    if (this.entries.size === 0) return { inserted: 0, updated: 0 };
    try {
      await this.loadPriorFor(
        supabase,
        this.all().map((e) => e.listingId)
      );
      const { inserts, updates } = this.plannedWrites();
      const seenAt = new Date().toISOString();
      const toRow = (e: SightingEntry) => ({
        run_id: runId,
        listing_id: e.listingId,
        source: e.source,
        query: e.query,
        title: e.title,
        company: e.company,
        location: e.location,
        url: e.url,
        stage: e.stage,
        skip_reason: e.skipReason,
        skip_detail: e.skipDetail,
        matched_job_id: e.matchedJobId,
        triage_score: e.triageScore,
        settings_fp: this.settingsFp,
        ...(this.plan
          ? { plan_version: this.plan.version, direction: this.plan.directions.get(e.query.toLowerCase()) ?? null }
          : {}),
        seen_at: seenAt,
      });
      const write = async (rows: SightingEntry[], ignoreDuplicates: boolean) => {
        let n = 0;
        for (let i = 0; i < rows.length; i += WRITE_CHUNK) {
          const batch = rows.slice(i, i + WRITE_CHUNK).map(toRow);
          const { error } = await supabase
            .from("job_sightings")
            .upsert(batch, { onConflict: "listing_id,source,query", ignoreDuplicates });
          if (error) throw new Error(error.message);
          n += batch.length;
        }
        return n;
      };
      return { inserted: await write(inserts, true), updated: await write(updates, false) };
    } catch (err) {
      console.warn("[Sightings] Could not save this run's search record:", (err as Error)?.message || err);
      return { inserted: 0, updated: 0 };
    }
  }

  private add(
    input: SightingInput,
    stage: SightingStage,
    skipReason: SkipReason | null,
    skipDetail: string | null,
    matchedJobId: string | null
  ): void {
    const listingId = String(input.listingId ?? "").trim();
    if (!listingId || !input.source) return;
    const entry: SightingEntry = {
      listingId,
      source: input.source,
      query: (input.query ?? "").trim().slice(0, 200),
      title: clean(input.title),
      company: clean(input.company),
      location: clean(input.location),
      url: clean(input.url, 1000),
      stage,
      skipReason,
      skipDetail: clean(skipDetail),
      matchedJobId,
      triageScore: typeof input.triageScore === "number" ? Math.round(input.triageScore) : null,
    };
    const key = sightingKey(entry.listingId, entry.source, entry.query);
    const current = this.entries.get(key);
    this.entries.set(key, current ? stronger(current, entry) : entry);
  }
}
