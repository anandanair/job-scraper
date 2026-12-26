import { describe, expect, it } from "vitest";
import { validateLLMSettings } from "@/lib/llm/gateway";
import { calculateMainAiCost, CURATED_MODELS, canonicalModelId, resolveModelCatalogEntry } from "./modelCatalog";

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

describe("what the main AI costs", () => {
  const paid = resolveModelCatalogEntry("fireworks", NEW_ID);
  const cost = (options: Partial<Parameters<typeof calculateMainAiCost>[2]>) =>
    calculateMainAiCost(paid, "paid", { resumesPerDay: 2, sites: 4, sorts: false, ...options });

  it("counts sorting only when the main AI does it, for each site", () => {
    expect(cost({}).sortingCalls).toBe(0);
    expect(cost({}).dailyCalls).toBe(17); // 10 explanations and 2 resumes
    expect(cost({ sorts: true }).sortingCalls).toBe(44);
    expect(cost({ sorts: true, sites: 1 }).sortingCalls).toBe(11);
    expect(cost({ sorts: true }).estimatedCost).toBeGreaterThan(cost({}).estimatedCost);
  });

  it("goes up with the resumes written a day", () => {
    expect(cost({ resumesPerDay: 6 }).estimatedCost).toBeGreaterThan(cost({}).estimatedCost);
  });

  it("says when a free plan is too small", () => {
    const free = CURATED_MODELS.find((m) => m.supportsFreeTier && calculateMainAiCost(m, "free", { resumesPerDay: 1, sites: 1, sorts: false }).rpdCap);
    expect(free).toBeDefined();
    expect(calculateMainAiCost(free!, "free", { resumesPerDay: 5000, sites: 4, sorts: true }).isOverRpdQuota).toBe(true);
  });
});
