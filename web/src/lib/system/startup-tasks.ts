import { getPackagedMode } from "@/lib/paths";
import { triggerPipelineBackground } from "@/lib/system/local-scheduler";
import { createSupabaseStaticClient, isSupabaseConfigured } from "@/utils/supabase/server";

/**
 * Server start work the first page doesn't need. Next.js answers no request until
 * instrumentation's register() returns, so nothing here may be awaited there.
 */

/** Same delay as the desktop app's own check (desktop/src/scheduler.ts). */
export const CATCH_UP_DELAY_MS = 90_000;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Turns Wi-Fi / Tailscale phone access back on, without holding up the first page. */
export function resumePhoneAccessInBackground(): void {
  void (async () => {
    const { resumePhoneAccessOnStartup } = await import("@/lib/phone-access/service");
    await resumePhoneAccessOnStartup();
  })().catch((err) => {
    console.warn("[Shortlisted] Phone access resume skipped:", errorText(err));
  });
}

/** Looks for jobs once after start, because the computer may have been off for a while. */
async function runStartVisit(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const { data: settings } = await createSupabaseStaticClient()
    .from("app_settings")
    .select("automation_mode, setup_completed")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!settings?.setup_completed || settings.automation_mode !== "local") return;

  const triggered = triggerPipelineBackground(false);
  if (triggered.started) {
    console.log(`[Shortlisted] Started looking for jobs (PID ${triggered.pid}).`);
  }
}

/**
 * Looks for jobs a while after start: a search running while the app opens competes
 * with the first page for the CPU, the disk and the local database. The desktop app has its own
 * check, which also respects the tray's on/off switch, so the server leaves it to that.
 */
export function scheduleMissedRunCatchUp(): void {
  if (getPackagedMode() === "electron") return;
  const timer = setTimeout(() => {
    runStartVisit().catch((err) => {
      console.warn("[Shortlisted] Startup schedule catch-up skipped:", errorText(err));
    });
  }, CATCH_UP_DELAY_MS);
  timer.unref();
}
