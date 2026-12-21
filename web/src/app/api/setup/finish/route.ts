import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/utils/supabase/server";
import { getAppSettings, updateAppSettings } from "@/lib/supabase/queries";
import { validateLLMSettings } from "@/lib/llm/gateway";
import { isSameLLMTarget } from "@/lib/security/settings-secrets";
import { markSetupComplete } from "@/lib/setup/setupState";
import { resolveGeoLocation } from "@/lib/setup/geoLocations";
import { SETUP_STEP_COUNT } from "@/lib/setup/setupSteps";
import { LEGACY_SETUP_COOKIE, SETUP_COOKIE, SETUP_COOKIE_OPTIONS } from "@/lib/setup/setup-cookie";
import { demoGuard } from "@/lib/demo/guard";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  try {
    let body: any = {};
    try {
      body = await req.json();
    } catch {
      // Body may be empty if called purely to finalize
    }

    const {
      llmApiKey,
      llmModel,
      llmProvider,
      llmBaseUrl,
      llmTier,
      llmMaxRpm,
      llmRequestDelaySeconds,
      linkedinSearchQueries,
      linkedinLocation,
    } = body;

    // 1. Update app_settings in Supabase (Single Source of Truth)
    // Only update configuration fields if explicitly passed; NEVER overwrite with hardcoded defaults!
    if (isSupabaseConfigured()) {
      const updatePayload: any = {
        setup_completed: true,
        setup_step: SETUP_STEP_COUNT,
      };

      const newKey = typeof llmApiKey === "string" ? llmApiKey.trim() : "";
      const touchesLLMTarget =
        (llmProvider && typeof llmProvider === "string") ||
        (llmModel && typeof llmModel === "string") ||
        typeof llmBaseUrl === "string";

      if (touchesLLMTarget) {
        const current = await getAppSettings();
        const provider = typeof llmProvider === "string" && llmProvider ? llmProvider : current?.llm_provider;
        const model = typeof llmModel === "string" && llmModel ? llmModel : current?.llm_model;
        const baseUrl = typeof llmBaseUrl === "string" ? llmBaseUrl.trim() || null : current?.llm_base_url;
        const sameTarget = isSameLLMTarget(current, { provider, baseUrl });

        let validated;
        try {
          validated = validateLLMSettings({
            provider,
            model,
            // Placeholder only lets provider/model/base URL be validated when no key exists yet; never stored.
            apiKey: newKey || (sameTarget ? current?.llm_api_key : "") || "validation-placeholder",
            baseUrl,
          });
        } catch (validationErr: any) {
          return NextResponse.json(
            { error: validationErr.message || "Invalid AI configuration." },
            { status: 400 }
          );
        }

        updatePayload.llm_provider = validated.provider;
        updatePayload.llm_model = validated.model;
        updatePayload.llm_base_url =
          validated.provider === "openai_compatible" ? validated.baseUrl || null : null;
        if (!newKey && !sameTarget) {
          // Provider or endpoint changed without a new key: never carry the old key to a new target.
          updatePayload.llm_api_key = null;
        }
      }
      if (llmTier && typeof llmTier === "string") updatePayload.llm_tier = llmTier;
      if (llmMaxRpm !== undefined && llmMaxRpm !== null) updatePayload.llm_max_rpm = Number(llmMaxRpm);
      if (llmRequestDelaySeconds !== undefined && llmRequestDelaySeconds !== null) {
        updatePayload.llm_request_delay_seconds = Number(llmRequestDelaySeconds);
      }
      if (llmApiKey && typeof llmApiKey === "string" && llmApiKey.trim().length > 0) {
        updatePayload.llm_api_key = llmApiKey.trim();
      }
      if (Array.isArray(linkedinSearchQueries) && linkedinSearchQueries.length >= 1) {
        updatePayload.linkedin_search_queries = linkedinSearchQueries;
        updatePayload.careers_future_search_queries = linkedinSearchQueries;
      }
      if (linkedinLocation && typeof linkedinLocation === "string") {
        const resolved = resolveGeoLocation(linkedinLocation);
        updatePayload.linkedin_location = resolved.name;
        updatePayload.linkedin_geo_id = resolved.geoId;
      }

      try {
        await updateAppSettings(updatePayload);
      } catch (dbErr: any) {
        console.warn("Notice updating app_settings during finish:", dbErr.message);
      }

      // Auto-apply any pending migrations if booster RPC is available
      // Ensures the user never sees a pending migration banner upon landing on dashboard
      try {
        const { createSupabaseStaticClient } = await import("@/utils/supabase/server");
        const { runPendingMigrations } = await import("@/lib/setup/runMigrations");
        const adminSupabase = createSupabaseStaticClient();
        await runPendingMigrations(adminSupabase, true);
      } catch (migErr: any) {
        console.warn("Notice checking migrations during finish:", migErr?.message || migErr);
      }
    }

    // 2. Mark setup complete in-memory and database
    await markSetupComplete();

    // 3. Return response with persistent authentication cookie
    const response = NextResponse.json({
      success: true,
      message: "Setup completed successfully.",
    });

    response.cookies.set(SETUP_COOKIE, "true", SETUP_COOKIE_OPTIONS);
    response.cookies.delete(LEGACY_SETUP_COOKIE);

    return response;
  } catch (error: any) {
    console.error("Error in /api/setup/finish:", error);
    return NextResponse.json(
      { error: error.message || "Failed to finalize setup." },
      { status: 500 }
    );
  }
}
