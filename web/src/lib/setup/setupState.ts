import fs from "fs";
import path from "path";
import { updateAppSettings, getAppSettings } from "@/lib/supabase/queries";
import { readEnvKeyFromDisk } from "@/lib/env";
import { SETUP_STEP_COUNT, SetupStep, clampSetupStep } from "@/lib/setup/setupSteps";

export interface SetupState {
  step: SetupStep;
  isCompleted: boolean;
}

function readEnvKeyValue(key: string): string | null {
  return readEnvKeyFromDisk(key) || null;
}

/**
 * Returns current setup state with Supabase app_settings as the Single Source of Truth,
 * gracefully falling back to in-memory environment variables if offline.
 */
export async function getSetupState(): Promise<SetupState> {
  const envUrl =
    readEnvKeyValue("NEXT_PUBLIC_SUPABASE_URL") ||
    readEnvKeyValue("SUPABASE_URL") ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL;

  const hasSupabase = Boolean(envUrl);
  if (!hasSupabase) {
    return { step: 1, isCompleted: false };
  }

  // 1. Authoritative check: Supabase app_settings table
  try {
    const settings = await getAppSettings();
    if (settings) {
      if ((settings as any).setup_completed) {
        return { step: SETUP_STEP_COUNT, isCompleted: true };
      }
      if ((settings as any).setup_step) {
        // Legacy installs may hold 5 or 6 (old 6-step wizard); clamp into 1-4.
        return { step: clampSetupStep((settings as any).setup_step), isCompleted: false };
      }
    }
  } catch {
    // Ignore db read issues during early setup
  }

  return { step: 1, isCompleted: false };
}

/**
 * Saves active setup step directly to Supabase app_settings table (Single Source of Truth).
 * Does NOT touch .env files to prevent Next.js dev server hot-restarts.
 */
export async function saveSetupStep(step: SetupStep): Promise<void> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await updateAppSettings({
        setup_step: step,
      } as any);
      break;
    } catch (err: any) {
      if (attempt < 3 && err.message?.includes("fetch failed")) {
        await new Promise((resolve) => setTimeout(resolve, 800));
      } else if (attempt === 3) {
        if (!err.message?.includes("fetch failed")) {
          console.warn("Notice: Could not persist setup_step to Supabase table:", err.message);
        }
      }
    }
  }
}

/**
 * Marks setup completely finished in Supabase app_settings table (Single Source of Truth).
 * Does NOT touch .env files to ensure seamless, instant dashboard launch.
 */
export async function markSetupComplete(): Promise<void> {
  try {
    await updateAppSettings({
      setup_step: SETUP_STEP_COUNT,
      setup_completed: true,
    } as any);
  } catch (err: any) {
    console.warn("Notice: Could not persist setup_completed to Supabase table:", err.message);
  }
}
