import { NextResponse } from "next/server";
import { redactAppSettings } from "@/lib/security/settings-secrets";
import fs from "fs";
import path from "path";
import { currentDir } from "@/lib/paths";
import { getDatabaseStatus } from "@/lib/setup/databaseStatus";
import { getSetupState } from "@/lib/setup/setupState";
import { hasSavedPreferences, resolvePendingSetupStep } from "@/lib/setup/setupSteps";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDatabaseStatus();
    const url = db.supabaseUrl;
    const serviceKey = db.serviceKey;

    // 1. No database chosen yet -> Step 1 is pending
    if (!db.mode || !db.client) {
      return NextResponse.json({
        step: 1,
        dbMode: db.mode,
        supabaseConnected: false,
        missingTables: [],
        hasAiKey: false,
        hasResume: false,
        isComplete: false,
      });
    }

    // 2. The database answers and every core table exists
    let supabaseConnected = false;
    const missingTables = db.missingTables;
    let hasAiKey = false;
    let hasResume = false;
    let savedSettings: any = null;

    try {
      const supabase = db.client;
      const allCoreTablesExist = db.connected;

      if (allCoreTablesExist) {
        supabaseConnected = true;

        // Check app_settings for AI Key and preferences
        const { data: settingsData } = await supabase
          .from("app_settings")
          .select("*")
          .order("updated_at", { ascending: false })
          .limit(1)
          .single();

        if (settingsData) {
          savedSettings = settingsData;
          if (settingsData.llm_api_key) {
            hasAiKey = true;
          }
        }

        // Check base_resume table or bucket
        const { data: resumeData } = await supabase
          .from("base_resume")
          .select("id")
          .limit(1)
          .single();

        if (resumeData?.id) {
          hasResume = true;
        } else {
          // Check if resume.json exists in filesystem
          const isWebCwd = fs.existsSync(/*turbopackIgnore: true*/ path.resolve(currentDir(), "next.config.ts")) || 
                           fs.existsSync(/*turbopackIgnore: true*/ path.resolve(currentDir(), "next.config.js"));
          const rootResume = isWebCwd
            ? path.resolve(currentDir(), "..", "resume.json")
            : path.resolve(currentDir(), "resume.json");
          if (fs.existsSync(rootResume)) {
            hasResume = true;
          }
        }
      }
    } catch (dbErr) {
      console.warn("Could not query the database during status check:", dbErr);
    }

    // Determine current pending step
    const setupState = await getSetupState();
    const hasPreferences = hasSavedPreferences(savedSettings);
    const pendingStep = resolvePendingSetupStep({
      databaseReady: supabaseConnected,
      hasAiKey,
      hasResume,
    });

    const isComplete = Boolean(
      setupState.isCompleted ||
      (savedSettings as any)?.setup_completed
    );

    return NextResponse.json({
      step: pendingStep,
      dbMode: db.mode,
      supabaseConnected,
      missingTables,
      supabaseUrl: url,
      // The service-role key is only needed by the wizard while setup is in progress.
      supabaseServiceRoleKey: isComplete ? "" : serviceKey,
      hasAiKey,
      hasResume,
      hasPreferences,
      isComplete,
      savedSettings: redactAppSettings(savedSettings),
      llmModel: savedSettings?.llm_model || "gemini-3.8-flash",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to check setup status", step: 1 },
      { status: 500 }
    );
  }
}
