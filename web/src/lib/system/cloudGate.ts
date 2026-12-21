import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Cloud runs (GitHub Actions on the user's fork) stop once the data in their Supabase project
 * was moved to this computer: the move sets app_settings.data_moved_to_local_at there.
 * Without this, the fork's schedules would keep scraping and scoring into a copy nobody uses.
 */

export function isGithubActions(env: Record<string, string | undefined> = process.env): boolean {
  return env.GITHUB_ACTIONS === "true";
}

/** Pure rule, exported for tests. */
export function shouldSkipCloudRun(input: { githubActions: boolean; movedAt: string | null | undefined }): boolean {
  return input.githubActions && Boolean(input.movedAt);
}

/** When this project's data was moved to a computer, or null (also on any read error). */
export async function getDataMovedAt(supabase: SupabaseClient): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from("app_settings")
      .select("data_moved_to_local_at")
      .not("data_moved_to_local_at", "is", null)
      .limit(1)
      .maybeSingle();
    if (error) return null;
    return (data?.data_moved_to_local_at as string | null | undefined) ?? null;
  } catch {
    return null;
  }
}

/** True when this is a cloud run whose data has moved to a computer (callers then skip). */
export async function isDataMovedAway(supabase: SupabaseClient): Promise<boolean> {
  if (!isGithubActions()) return false;
  const movedAt = await getDataMovedAt(supabase);
  const skip = shouldSkipCloudRun({ githubActions: true, movedAt });
  if (skip) {
    console.log(
      `[Cloud] Your data was moved to your computer on ${movedAt}, so cloud runs are off. ` +
        "Turn off this fork's workflows in GitHub → Actions to stop these checks."
    );
  }
  return skip;
}
