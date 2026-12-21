import { getPackagedMode } from "@/lib/paths";
import { appEnv } from "@/lib/env-compat";

/** Tells the desktop app's main process about a scheduler change (no-op outside Electron). */
export async function notifyDesktopControl(pathname: string): Promise<void> {
  if (getPackagedMode() !== "electron") return;
  const controlUrl = appEnv("DESKTOP_CONTROL_URL");
  const token = appEnv("DESKTOP_TOKEN");
  if (!controlUrl || !token) return;
  try {
    await fetch(`${controlUrl}${pathname}`, {
      method: "POST",
      headers: { "x-shortlisted-token": token },
    });
  } catch {
    // non-fatal
  }
}
