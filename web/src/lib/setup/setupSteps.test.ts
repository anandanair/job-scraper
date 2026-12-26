import { describe, expect, it } from "vitest";
import { aiScreen, clampSetupStep, hasSavedPreferences, resolvePendingSetupStep } from "./setupSteps";

describe("clampSetupStep", () => {
  it("maps legacy steps 5 and 6 to the last step", () => {
    expect(clampSetupStep(5)).toBe(4);
    expect(clampSetupStep(6)).toBe(4);
  });

  it("keeps valid steps and falls back to 1 for junk", () => {
    expect(clampSetupStep(3)).toBe(3);
    expect(clampSetupStep("2")).toBe(2);
    expect(clampSetupStep(undefined)).toBe(1);
    expect(clampSetupStep(0)).toBe(1);
    expect(clampSetupStep("abc")).toBe(1);
  });
});

describe("aiScreen", () => {
  it("asks for the Google key until it is saved or skipped, also after closing setup halfway", () => {
    expect(aiScreen(false, null)).toBe("google");
    expect(aiScreen(false, { sorter_provider: null, sorter_api_key_set: false })).toBe("google");
    expect(aiScreen(false, { sorter_provider: "google", sorter_api_key_set: true })).toBe("main");
    expect(aiScreen(false, { sorter_provider: "main" })).toBe("main");
    expect(aiScreen(true, null)).toBe("main");
  });
});

describe("hasSavedPreferences", () => {
  it("needs at least one non-empty search and a location", () => {
    expect(hasSavedPreferences({ linkedin_search_queries: ["Designer"], linkedin_geo_id: "1" })).toBe(true);
    expect(hasSavedPreferences({ linkedin_search_queries: ["  "], linkedin_geo_id: "1" })).toBe(false);
    expect(hasSavedPreferences({ linkedin_search_queries: ["Designer"], linkedin_geo_id: "" })).toBe(false);
    expect(hasSavedPreferences({ linkedin_search_queries: ["Designer"], linkedin_geo_id: "", linkedin_location: "Austin, TX" })).toBe(true);
    expect(hasSavedPreferences(null)).toBe(false);
  });
});

describe("resolvePendingSetupStep", () => {
  it("returns the first unfinished step", () => {
    expect(resolvePendingSetupStep({ databaseReady: false, hasAiKey: true, hasResume: true })).toBe(1);
    expect(resolvePendingSetupStep({ databaseReady: true, hasAiKey: false, hasResume: true })).toBe(2);
    expect(resolvePendingSetupStep({ databaseReady: true, hasAiKey: true, hasResume: false })).toBe(3);
    expect(resolvePendingSetupStep({ databaseReady: true, hasAiKey: true, hasResume: true })).toBe(4);
  });
});
