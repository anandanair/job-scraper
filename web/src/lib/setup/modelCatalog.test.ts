import { describe, expect, it } from "vitest";
import { validateLLMSettings } from "@/lib/llm/gateway";
import { CURATED_MODELS, canonicalModelId, resolveModelCatalogEntry } from "./modelCatalog";

const NEW_ID = "accounts/fireworks/models/deepseek-v4p1-flash-1214";

describe("retired model routing", () => {
  it.each([
    "accounts/fireworks/models/deepseek-v4p1-flash",
    "accounts/fireworks/models/deepseek-v4p1-flash-1017",
    "deepseek-v4p1-flash",
    "deepseek-v4p1-flash-1017",
  ])("routes %s to the 1214 release", (id) => {
    expect(canonicalModelId("fireworks", id)).toBe(NEW_ID);
    expect(resolveModelCatalogEntry("fireworks", id).id).toBe(NEW_ID);
    const validated = validateLLMSettings({ provider: "fireworks", model: id, apiKey: "fw_test" });
    expect(validated.model).toBe(NEW_ID);
  });

  it("leaves current and other providers' models untouched", () => {
    expect(canonicalModelId("fireworks", NEW_ID)).toBe(NEW_ID);
    expect(canonicalModelId("fireworks", "glm-5p3")).toBe("glm-5p3");
    expect(canonicalModelId("openai_compatible", "deepseek-v4p1-flash")).toBe("deepseek-v4p1-flash");
  });

  it("no longer lists the retired model in the catalog", () => {
    const ids = CURATED_MODELS.map((m) => m.id);
    expect(ids).not.toContain("accounts/fireworks/models/deepseek-v4p1-flash");
    expect(ids).toContain(NEW_ID);
  });
});
