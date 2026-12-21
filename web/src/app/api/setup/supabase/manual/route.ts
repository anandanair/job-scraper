import { NextResponse } from "next/server";
import { validateEnvVariables, writeEnvFiles } from "@/lib/setup/envWriter";
import { createClient } from "@supabase/supabase-js";
import { saveSetupStep } from "@/lib/setup/setupState";
import { getDbMode } from "@/lib/db/mode";
import { setPendingTarget } from "@/lib/db/move/target";
import { demoGuard } from "@/lib/demo/guard";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    const body = await req.json();
    const supabaseUrl = body?.supabaseUrl?.trim();
    const serviceRoleKey = body?.serviceRoleKey?.trim();
    const anonKey = body?.anonKey?.trim();
    // "move": Settings → Data → Move to Supabase. Check the keys but keep using the local
    // database; the move writes them once the data is copied.
    const forMove = body?.purpose === "move";
    if (forMove && getDbMode() !== "local") {
      return NextResponse.json({ error: "Your data is not on this computer." }, { status: 409 });
    }

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Supabase Project URL and Service Role Key are required." },
        { status: 400 }
      );
    }

    try {
      validateEnvVariables({ supabaseUrl, anonKey, serviceRoleKey });
    } catch (validationErr: any) {
      return NextResponse.json({ error: validationErr.message }, { status: 400 });
    }

    // 1. Verify connection with Supabase client
    const supabaseClient = createClient(supabaseUrl, serviceRoleKey);
    const { error: testErr } = await supabaseClient
      .from("jobs")
      .select("count", { count: "exact", head: true });

    // Note: If 'jobs' table doesn't exist yet, it will return PGRST205 or similar,
    // which confirms the credentials are valid even if schema hasn't run yet.
    if (testErr && testErr.code === "PGRST301") {
      return NextResponse.json(
        { error: "Invalid API credentials. Please check your Project URL and Secret key." },
        { status: 401 }
      );
    }

    // Storage buckets deprecated: PDFs are compiled dynamically on-the-fly in-memory via PDFKit

    // 3. Write files & set environment variables
    if (forMove) {
      setPendingTarget({ url: supabaseUrl, serviceRoleKey, anonKey: anonKey || null });
    } else {
      writeEnvFiles({
        supabaseUrl,
        anonKey,
        serviceRoleKey,
      });
    }

    // 4. Verify all core database tables exist
    const checkTable = async (tableName: string) => {
      const { error } = await supabaseClient.from(tableName).select("*").limit(1);
      return !error || error.code === "PGRST116";
    };

    const [hasJobs, hasAppSettings, hasBaseResume, hasStyles] = await Promise.all([
      checkTable("jobs"),
      checkTable("app_settings"),
      checkTable("base_resume"),
      checkTable("resume_style_settings"),
    ]);

    const missingTables = Object.entries({
      jobs: hasJobs,
      app_settings: hasAppSettings,
      base_resume: hasBaseResume,
      resume_style_settings: hasStyles,
    })
      .filter(([_, exists]) => !exists)
      .map(([name]) => name);

    const allTablesExist = missingTables.length === 0;

    if (allTablesExist && !forMove) {
      await saveSetupStep(2);
    }

    return NextResponse.json({
      success: true,
      supabaseUrl,
      missingTables,
      allTablesExist,
      message: allTablesExist
        ? "Connected and credentials saved successfully."
        : "Connected, but some database tables are missing. Please run the setup SQL schema.",
    });
  } catch (error: any) {
    console.error("Error in /api/setup/supabase/manual:", error);
    return NextResponse.json(
      { error: error.message || "Failed to connect to Supabase." },
      { status: 500 }
    );
  }
}
