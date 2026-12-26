/**
 * Next.js instrumentation hook - runs once per server process, before the app
 * starts serving requests.
 *
 * 1. Applies any pending database migrations so a user who updates the code and
 *    launches the app gets the matching schema without clicking anything.
 * 2. When running locally, turns phone access back on and plans the check for a scheduled
 *    search missed while the computer was off (lib/system/startup-tasks.ts).
 *
 * No request is answered until register() returns, so only await what the first page needs.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Throwaway servers (e.g. scripts/capture-screenshots.ts on a temporary data folder) must not
  // re-point the user's hourly task, migrate folders or start a catch-up run.
  if (process.env.SHORTLISTED_SKIP_STARTUP_TASKS === "1") return;

  // Seconds since the server process started, for the log: shows which part of a slow start is slow.
  const stages: string[] = [];
  // performance.now() counts from process start too; Next also compiles this file for Edge,
  // where it warns about process.uptime().
  const mark = (stage: string) => stages.push(`${stage} ${(performance.now() / 1000).toFixed(1)}s`);
  mark("code loaded");

  // Installs from before the rename to Shortlisted (v3.4): move JobTrack-named settings, the
  // private .jobtrack folder and the hourly task over to the new names. Each step is safe to
  // repeat and leaves the old names working if it can't finish. Then point the hourly task at
  // where its files are now (they live in the private folder, which may just have moved).
  try {
    const { migrateLegacyEnvKeys } = await import("@/lib/setup/envWriter");
    const { changed } = migrateLegacyEnvKeys();
    if (changed.length) console.log(`[Shortlisted] Renamed JobTrack settings in ${changed.join(", ")}.`);
    const { migrateMetaDirAtStartup } = await import("@/lib/meta-dir");
    migrateMetaDirAtStartup();
    const { migrateLegacySchedule, refreshLocalScheduleIfStale } = await import(
      "@/lib/system/local-scheduler"
    );
    const schedule = migrateLegacySchedule();
    if (schedule.migrated) console.log("[Shortlisted] Moved the hourly background task to its new name.");
    else if (schedule.error) console.warn("[Shortlisted] Couldn't rename the hourly background task:", schedule.error);
    const refresh = refreshLocalScheduleIfStale();
    if (refresh.refreshed) console.log("[Shortlisted] Updated the hourly background task to this install's folders.");
    else if (refresh.error) console.warn("[Shortlisted] Couldn't update the hourly background task:", refresh.error);
  } catch (renameErr) {
    console.warn(
      "[Shortlisted] Rename migration skipped:",
      renameErr instanceof Error ? renameErr.message : renameErr
    );
  }

  try {
    const { createSupabaseStaticClient, isSupabaseConfigured } = await import(
      "@/utils/supabase/server"
    );

    if (!isSupabaseConfigured()) {
      return;
    }

    // Local mode: start the database host now and keep it running while the app is open.
    const { isLocalMode } = await import("@/lib/db/mode");
    if (isLocalMode()) {
      const { ensureDbHost, startKeepalive } = await import("@/lib/db/local/hostClient");
      await ensureDbHost();
      startKeepalive();
      mark("database ready");
    }

    // Older setup versions copied the service-role key into NEXT_PUBLIC_SUPABASE_ANON_KEY, which
    // inlines it into the browser bundle. Warn loudly so the user can rotate it.
    const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (publicKey && publicKey === process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error(
        "[Shortlisted] SECURITY: NEXT_PUBLIC_SUPABASE_ANON_KEY equals the service-role key, so it is exposed to the browser. " +
          "Replace it with your project's anon/publishable key in web/.env.local, rotate the service-role key in Supabase, and rebuild."
      );
    }

    const { runPendingMigrations } = await import("@/lib/setup/runMigrations");
    const supabase = createSupabaseStaticClient();
    const result = await runPendingMigrations(supabase, true);
    mark("migrations checked");

    if (result.appliedCount > 0) {
      console.log(
        `[Shortlisted] Applied ${result.appliedCount} database migration(s).`
      );
    }

    if (!result.ok && result.remaining > 0) {
      console.warn(
        `[Shortlisted] ${result.remaining} database migration(s) still pending. ${result.reason || ""}`.trim()
      );
    }

    // Not awaited: the first page doesn't need these.
    if (process.env.VERCEL !== "1" && process.env.NODE_ENV !== "test") {
      const { resumePhoneAccessInBackground, scheduleMissedRunCatchUp } = await import(
        "@/lib/system/startup-tasks"
      );
      resumePhoneAccessInBackground();
      scheduleMissedRunCatchUp();
    }
  } catch (error: any) {
    console.warn("[Shortlisted] Startup migration check skipped:", error?.message || error);
  } finally {
    console.log(`[Startup] server: ${stages.join(", ")}`);
  }
}
