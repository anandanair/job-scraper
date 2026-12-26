import { NextResponse } from "next/server";
import { getAppSettings, updateAppSettings } from "@/lib/supabase/queries";
import { resolveGeoLocation } from "@/lib/setup/geoLocations";
import { validateLLMSettings } from "@/lib/llm/gateway";
import { isSameLLMTarget, resolveStoredApiKey, redactAppSettings } from "@/lib/security/settings-secrets";
import { isValidTimezone } from "@/lib/schedule-utils";
import { clampDailyApplyGoal, sanitizeScreeningVault } from "@/lib/daily-sprint";
import { AppSettings } from "@/types";
import { isDemoRequest } from "@/lib/demo/profile";
import { AI_SETTING_KEYS } from "@/lib/demo/aiSettings";
import { isPhoneRequest } from "@/lib/phone-access/secret";
import { PHONE_BLOCKED_MESSAGE, PROTECTED_PHONE_SETTINGS_KEYS } from "@/lib/phone-access/policy";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// Columns the settings form may never write directly (system-managed or response-only).
const PROTECTED_KEYS = [
  "id",
  "created_at",
  "updated_at",
  "setup_step",
  "setup_completed",
  "last_scraped_at",
  "llm_api_key_set",
  "llm_api_key_hint",
  "sorter_api_key_set",
  "sorter_api_key_hint",
  "appearance_palette",
  "appearance_mode",
] as const;

export async function GET() {
  try {
    const settings = await getAppSettings();
    return NextResponse.json({ settings: redactAppSettings(settings) });
  } catch (err: unknown) {
    console.error("GET /api/settings error:", err);
    return NextResponse.json(
      { error: "Failed to retrieve app settings", details: errorMessage(err) },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const raw = (await request.json()) as Record<string, unknown>;

    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
    }

    const body: Partial<AppSettings> & Record<string, unknown> = { ...raw };
    for (const key of PROTECTED_KEYS) delete body[key];

    // Paired phones may not modify AI credentials, GitHub link, or automation mode.
    if (isPhoneRequest(request.headers)) {
      const current = await getAppSettings();
      const hasText = (value: unknown) => typeof value === "string" && value.trim().length > 0;
      if (hasText(body.llm_api_key) || hasText(body.sorter_api_key) || body.sorter_api_key === null) {
        return NextResponse.json({ error: PHONE_BLOCKED_MESSAGE, phoneBlocked: true }, { status: 403 });
      }
      for (const key of PROTECTED_PHONE_SETTINGS_KEYS) {
        if (key === "llm_api_key" || key === "sorter_api_key") continue; // blank here: keeps the saved key
        if (body[key] !== undefined) {
          const prevVal = current ? (current as unknown as Record<string, unknown>)[key] : undefined;
          if (JSON.stringify(body[key]) !== JSON.stringify(prevVal)) {
            return NextResponse.json({ error: PHONE_BLOCKED_MESSAGE, phoneBlocked: true }, { status: 403 });
          }
          delete body[key];
        }
      }
    }

    // A demo uses the user's real AI settings and can't change them: the form sends every
    // field back, so AI fields are dropped rather than refused.
    if (await isDemoRequest()) {
      for (const key of AI_SETTING_KEYS) delete body[key];
    }

    const current = await getAppSettings();

    // --- LLM credentials: a blank key means "keep the saved key", but only for the same provider/endpoint.
    const submittedKey = typeof body.llm_api_key === "string" ? body.llm_api_key.trim() : "";
    delete body.llm_api_key;

    const touchesLLM =
      submittedKey.length > 0 ||
      body.llm_provider !== undefined ||
      body.llm_model !== undefined ||
      body.llm_base_url !== undefined;

    if (touchesLLM) {
      const provider = body.llm_provider ?? current?.llm_provider;
      const model = body.llm_model ?? current?.llm_model;
      const baseUrl =
        body.llm_base_url !== undefined ? (body.llm_base_url as string | null) : current?.llm_base_url;
      const sameTarget = isSameLLMTarget(current, { provider, baseUrl });

      let validated;
      try {
        validated = validateLLMSettings({
          provider,
          model,
          // A missing key must not block saving unrelated settings, so validate provider/model/
          // base URL with a placeholder when no key is available. The placeholder is never stored.
          apiKey: submittedKey || (sameTarget ? current?.llm_api_key : "") || "validation-placeholder",
          baseUrl,
        });
      } catch (validationErr: unknown) {
        return NextResponse.json(
          { error: errorMessage(validationErr) || "Invalid AI configuration." },
          { status: 400 }
        );
      }

      body.llm_provider = validated.provider;
      body.llm_model = validated.model;
      body.llm_base_url = validated.provider === "openai_compatible" ? validated.baseUrl || null : null;
      if (submittedKey) {
        body.llm_api_key = submittedKey;
      } else if (!sameTarget) {
        // Provider or endpoint changed without a new key: never carry the old key to a new target.
        body.llm_api_key = resolveStoredApiKey({ submittedKey: "", stored: current, provider: validated.provider, baseUrl }) || null;
      }
    }

    // --- Sorter: a blank key keeps the saved one, null removes it.
    if (body.sorter_api_key !== undefined && body.sorter_api_key !== null) {
      const sorterKey = typeof body.sorter_api_key === "string" ? body.sorter_api_key.trim() : "";
      if (sorterKey) body.sorter_api_key = sorterKey;
      else delete body.sorter_api_key;
    }
    if (body.sorter_provider !== undefined && body.sorter_provider !== null && !["google", "main"].includes(body.sorter_provider)) {
      return NextResponse.json({ error: "Unknown choice for the fast sorter." }, { status: 400 });
    }

    if (body.schedule_timezone !== undefined && (typeof body.schedule_timezone !== "string" || !isValidTimezone(body.schedule_timezone))) {
      return NextResponse.json(
        { error: `Invalid schedule timezone "${String(body.schedule_timezone)}".` },
        { status: 400 }
      );
    }

    if (body.linkedin_location && typeof body.linkedin_location === "string") {
      const resolved = resolveGeoLocation(body.linkedin_location, body.linkedin_geo_id);
      body.linkedin_location = resolved.name;
      body.linkedin_geo_id = resolved.geoId;
      if (!resolved.name.toLowerCase().includes("singapore") && Array.isArray(body.scraping_sources)) {
        body.scraping_sources = body.scraping_sources.filter((s: string) => s !== "careers_future");
      }
    }

    if (body.daily_apply_goal !== undefined) {
      body.daily_apply_goal = clampDailyApplyGoal(body.daily_apply_goal);
    }

    if (body.screening_vault !== undefined) {
      body.screening_vault = sanitizeScreeningVault(body.screening_vault);
    }

    const updated = await updateAppSettings(body);
    return NextResponse.json({ success: true, settings: redactAppSettings(updated) });
  } catch (err: unknown) {
    console.error("POST /api/settings error:", err);
    return NextResponse.json(
      { error: "Failed to update app settings", details: errorMessage(err) },
      { status: 500 }
    );
  }
}
