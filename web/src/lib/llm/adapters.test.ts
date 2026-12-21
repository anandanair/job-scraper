import { describe, expect, it } from "vitest";
import { resolveModelCatalogEntry } from "@/lib/setup/modelCatalog";
import {
  REASONING_HEADROOM,
  buildGeminiThinkingConfig,
  withReasoningHeadroom,
  type AdapterRequest,
} from "./adapters";

describe("withReasoningHeadroom", () => {
  it("adds thinking room on top of the answer budget", () => {
    expect(withReasoningHeadroom(900, "low", 384_000)).toBe(900 + REASONING_HEADROOM.low);
  });

  it("leaves the budget alone when thinking is off or unknown", () => {
    expect(withReasoningHeadroom(900, "none", 384_000)).toBe(900);
    expect(withReasoningHeadroom(900, undefined, 384_000)).toBe(900);
    expect(withReasoningHeadroom(undefined, "high", 384_000)).toBeUndefined();
  });

  it("never goes past the model's output limit", () => {
    expect(withReasoningHeadroom(6000, "max", 16_000)).toBe(16_000);
  });
});

describe("buildGeminiThinkingConfig", () => {
  const geminiReq = (model: string, extra: Partial<AdapterRequest>): AdapterRequest => ({
    provider: "gemini",
    model,
    apiKey: "test",
    prompt: "hi",
    temperature: 0.2,
    jsonMode: false,
    timeoutMs: 1000,
    capabilities: resolveModelCatalogEntry("gemini", model).capabilities,
    ...extra,
  });

  // Gemini 3.8 Flash and Gemini 4 Carbon reject "minimal" with a 400.
  it.each(["gemini-3.8-flash", "gemini-4-carbon", "gemini-4-neon", "gemini-4-hydrogen", "gemini-some-future-model"])(
    "never sends minimal to %s when thinking is turned off",
    (model) => {
      expect(buildGeminiThinkingConfig(geminiReq(model, { thinkingMode: "off" }))).toEqual({
        thinkingLevel: "low",
      });
    }
  );

  it("still uses minimal where the model supports it", () => {
    expect(
      buildGeminiThinkingConfig(geminiReq("gemini-3.6-flash", { thinkingMode: "off" }))
    ).toEqual({ thinkingLevel: "minimal" });
  });

  it("snaps xhigh down to high on Gemini 4 Carbon", () => {
    expect(
      buildGeminiThinkingConfig(geminiReq("gemini-4-carbon", { reasoningEffort: "xhigh" }))
    ).toEqual({ thinkingLevel: "high" });
  });
});
