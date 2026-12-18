import { NextResponse } from "next/server";
import { callLLM } from "@/lib/llm";
import { validateLLMSettings } from "@/lib/llm/gateway";
import { getAppSettings } from "@/lib/supabase/queries";
import { resolveStoredApiKey } from "@/lib/security/settings-secrets";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { provider, model, apiKey, baseUrl } = body || {};

    const targetBaseUrl = typeof baseUrl === "string" ? baseUrl : undefined;
    // A blank key re-uses the saved key only for the same provider/endpoint it was saved for.
    const effectiveKey = resolveStoredApiKey({
      submittedKey: apiKey,
      stored: await getAppSettings(),
      provider,
      baseUrl: targetBaseUrl,
    });

    const validated = validateLLMSettings({
      provider,
      model,
      apiKey: effectiveKey,
      baseUrl: targetBaseUrl,
    });

    const startTime = Date.now();

    // Perform lightweight ping to verify provider credentials, endpoint, and model availability
    const result = await callLLM({
      prompt: "Reply with exactly the single word 'OK'. Do not include punctuation or explanations.",
      temperature: 0.1,
      // A key check needs no reasoning. Without this, Gemini 3 thinks at "high" by default and
      // can take longer than the timeout (the request still counts against the free daily limit).
      reasoningEffort: "none",
      maxTokens: 20,
      timeoutMs: 60000,
      apiKeyOverride: validated.apiKey,
      modelOverride: validated.model,
      providerOverride: validated.provider,
      baseUrlOverride: validated.baseUrl,
    }, 1); // one attempt: a key check should report problems right away, not retry

    const latencyMs = Date.now() - startTime;

    return NextResponse.json({
      success: true,
      message: `Connection successful! Responded in ${latencyMs}ms.`,
      provider: validated.provider,
      model: validated.model,
      latencyMs,
      sampleResponse: result.slice(0, 50),
    });
  } catch (err: any) {
    console.error("Test LLM error:", err);
    const status = err?.message?.includes("not configured") || err?.message?.includes("Unsupported") || err?.message?.includes("required") || err?.message?.includes("Invalid Base URL") ? 400 : 200;
    return NextResponse.json(
      {
        success: false,
        error: err.message || "Failed to connect to LLM provider. Please check your API key and model endpoint.",
      },
      { status }
    );
  }
}
