import type { SupabaseClient } from "@supabase/supabase-js";
import type { LoadedScraperSettings } from "@/lib/scraper/supabase-utils";
import type { Resume } from "@/types";
import { termDirections } from "@/lib/plan/to-profile";
import { settingsFingerprint } from "./fingerprint";
import { SightingRecorder, type FunnelSummary } from "./recorder";

/** A recorder for one scrape run, fingerprinted with the settings it runs under. */
export function createRunRecorder(
  settings: Pick<LoadedScraperSettings, "plan" | "planVersion" | "allTerms" | "dreamJobProfile" | "targetAtsCompanies" | "linkedinConfig">,
  activeSources: string[],
  resume: Resume | null
): SightingRecorder {
  return new SightingRecorder(
    settingsFingerprint({
      linkedinQueries: settings.allTerms,
      sources: activeSources,
      strictness: settings.linkedinConfig?.relevanceStrictness,
      targetAtsCompanies: settings.targetAtsCompanies,
      dreamJobProfile: settings.dreamJobProfile,
      guidance: settings.plan ? [settings.plan.ownWords, settings.plan.notes, ...settings.plan.dealbreakers] : [],
      resume,
    }),
    settings.plan && settings.planVersion !== null
      ? { version: settings.planVersion, directions: termDirections(settings.plan) }
      : null
  );
}

/** Saves the run's sightings (not on dry runs), logs a one-line funnel, and returns the summary for metrics. */
export async function finishRunRecorder(
  recorder: SightingRecorder,
  supabase: SupabaseClient,
  runId: string | null,
  dryRun: boolean
): Promise<FunnelSummary> {
  const summary = recorder.funnelSummary();
  const t = summary.totals;
  console.log(
    `[Sightings] This run looked at ${t.seen} listing(s): ${t.saved} new, ${t.known} already saved, ${t.skipped} skipped` +
      (t.remembered ? `, ${t.remembered} skipped before` : "") +
      "."
  );
  if (!dryRun) {
    const written = await recorder.flush(supabase, runId);
    console.log(`[Sightings] Recorded ${written.inserted} new and ${written.updated} updated sighting(s).`);
  }
  return summary;
}
