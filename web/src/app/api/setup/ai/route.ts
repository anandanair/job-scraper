import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/utils/supabase/server";
import { updateAppSettings, getAppSettings } from "@/lib/supabase/queries";
import { validateLLMSettings } from "@/lib/llm/gateway";
import { resolveStoredApiKey } from "@/lib/security/settings-secrets";
import { legacyPerRunBatch } from "@/lib/daily-limits";
import { demoGuard } from "@/lib/demo/guard";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    const body = await req.json();
    const {
      apiKey,
      model = "gemini-3.8-flash",
      provider = "gemini",
      baseUrl,
      tier = "free",
      maxRpm = 4,
      requestDelaySeconds = 15,
      jobsPerDay,
      resumesPerDay,
    } = body;

    let existingSettings = null;
    try {
      existingSettings = await getAppSettings();
    } catch {
      // ignore
    }

    // A blank key re-uses the saved key only for the same provider/endpoint it was saved for,
    // so a request can never redirect the stored key to a different endpoint.
    const targetBaseUrl = typeof baseUrl === "string" ? baseUrl : existingSettings?.llm_base_url;
    const candidateApiKey = resolveStoredApiKey({
      submittedKey: apiKey,
      stored: existingSettings,
      provider,
      baseUrl: targetBaseUrl,
    });

    let validated;
    try {
      validated = validateLLMSettings({
        provider,
        model,
        apiKey: candidateApiKey,
        baseUrl: targetBaseUrl,
      });
    } catch (validationErr: any) {
      return NextResponse.json(
        { error: validationErr.message || "Invalid AI configuration." },
        { status: 400 }
      );
    }

    // Build payload to update app_settings in Supabase as single source of truth
    const payload: Parameters<typeof updateAppSettings>[0] = {
      llm_provider: validated.provider,
      llm_model: validated.model,
      llm_api_key: validated.apiKey,
      llm_base_url: validated.provider === "openai_compatible" ? validated.baseUrl || null : null,
      llm_tier: tier,
      llm_max_rpm: Number(maxRpm) || 4,
      llm_request_delay_seconds: Number(requestDelaySeconds) || 15,
    };

    if (jobsPerDay !== undefined && jobsPerDay !== null) {
      const jpd = Number(jobsPerDay);
      // Older GitHub forks still read a per-run batch; current workers use the daily number.
      payload.jobs_to_score_per_run = legacyPerRunBatch(jpd);
    }

    if (resumesPerDay !== undefined && resumesPerDay !== null) {
      const rpd = Number(resumesPerDay);
      payload.jobs_to_customize_per_run = legacyPerRunBatch(rpd);
    }

    if (jobsPerDay !== undefined || resumesPerDay !== undefined) {
      const updatedMaxJobs = {
        ...(existingSettings?.max_jobs_per_search || {}),
      };
      if (jobsPerDay !== undefined && jobsPerDay !== null) {
        updatedMaxJobs.daily_jobs = Number(jobsPerDay);
      }
      if (resumesPerDay !== undefined && resumesPerDay !== null) {
        updatedMaxJobs.daily_resumes = Number(resumesPerDay);
      }
      payload.max_jobs_per_search = updatedMaxJobs;
    }

    if (isSupabaseConfigured()) {
      await updateAppSettings(payload);
    }

    return NextResponse.json({
      success: true,
      message: "AI configuration saved successfully.",
    });
  } catch (error: any) {
    console.error("Error in /api/setup/ai:", error);
    return NextResponse.json(
      { error: error.message || "Failed to save AI configuration." },
      { status: 500 }
    );
  }
}
