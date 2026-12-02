import { NextResponse } from "next/server";
import { callLLM } from "@/lib/llm";
import { validateLLMSettings } from "@/lib/llm/gateway";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { provider, model, apiKey, baseUrl } = body || {};

    const validated = validateLLMSettings({
      provider,
      model,
      apiKey: typeof apiKey === "string" ? apiKey : "",
      baseUrl: typeof baseUrl === "string" ? baseUrl : undefined,
    });

    const startTime = Date.now();

    // Perform lightweight ping to verify provider credentials, endpoint, and model availability
    const result = await callLLM({
      prompt: "Reply with exactly the single word 'OK'. Do not include punctuation or explanations.",
      temperature: 0.1,
      apiKeyOverride: validated.apiKey,
      modelOverride: validated.model,
      providerOverride: validated.provider,
      baseUrlOverride: validated.baseUrl,
    });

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
