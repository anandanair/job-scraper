import { describe, expect, it } from "vitest";
import type { AppSettings } from "@/types";
import { isSameLLMTarget, maskApiKey, redactAppSettings, resolveStoredApiKey } from "./settings-secrets";

const stored = {
  llm_provider: "openai_compatible",
  llm_base_url: "https://api.example.com/v1/",
  llm_api_key: "sk-secret-1234567890",
  sorter_api_key: "AIza-secret-4321",
} as unknown as AppSettings;

describe("redactAppSettings", () => {
  it("never returns the key, only a hint", () => {
    const out = redactAppSettings(stored);
    expect(out.llm_api_key).toBe("");
    expect(out.llm_api_key_set).toBe(true);
    expect(out.llm_api_key_hint).toBe("••••7890");
    expect(out).toMatchObject({ sorter_api_key: "", sorter_api_key_set: true, sorter_api_key_hint: "••••4321" });
    expect(JSON.stringify(out)).not.toMatch(/sk-secret|AIza/);
  });

  it("handles null and empty keys", () => {
    expect(redactAppSettings(null)).toBeNull();
    expect(maskApiKey("")).toBeNull();
    expect(maskApiKey("short")).toBe("••••");
  });
});

describe("resolveStoredApiKey", () => {
  it("prefers a newly submitted key", () => {
    expect(resolveStoredApiKey({ submittedKey: " new ", stored, provider: "gemini" })).toBe("new");
  });

  it("re-uses the stored key only for the same provider and endpoint", () => {
    expect(
      resolveStoredApiKey({ submittedKey: "", stored, provider: "openai_compatible", baseUrl: "https://API.example.com/v1" })
    ).toBe("sk-secret-1234567890");
    expect(
      resolveStoredApiKey({ submittedKey: "", stored, provider: "openai_compatible", baseUrl: "https://evil.test/v1" })
    ).toBe("");
    expect(resolveStoredApiKey({ submittedKey: "", stored, provider: "openai" })).toBe("");
  });

  it("uses the Google key for sorting only for Gemini", () => {
    expect(resolveStoredApiKey({ submittedKey: "", stored, provider: "gemini" })).toBe("AIza-secret-4321");
    expect(resolveStoredApiKey({ submittedKey: "", stored: { ...stored, sorter_api_key: null }, provider: "gemini" })).toBe("");
    const gemini = { ...stored, llm_provider: "gemini", llm_api_key: "own" } as AppSettings;
    expect(resolveStoredApiKey({ submittedKey: "", stored: gemini, provider: "gemini" })).toBe("own");
  });

  it("isSameLLMTarget ignores base URL for first-party providers", () => {
    const gem = { llm_provider: "gemini", llm_base_url: null } as unknown as AppSettings;
    expect(isSameLLMTarget(gem, { provider: "GEMINI", baseUrl: "https://whatever" })).toBe(true);
    expect(isSameLLMTarget(null, { provider: "gemini" })).toBe(false);
  });
});
