import { describe, expect, it } from "vitest";
import { isGithubActions, shouldSkipCloudRun } from "./cloudGate";

describe("cloud gate", () => {
  it("skips only cloud runs whose data moved", () => {
    expect(shouldSkipCloudRun({ githubActions: true, movedAt: "2026-12-21T00:00:00Z" })).toBe(true);
    expect(shouldSkipCloudRun({ githubActions: true, movedAt: null })).toBe(false);
    expect(shouldSkipCloudRun({ githubActions: false, movedAt: "2026-12-21T00:00:00Z" })).toBe(false);
    expect(shouldSkipCloudRun({ githubActions: false, movedAt: undefined })).toBe(false);
  });

  it("reads GITHUB_ACTIONS", () => {
    expect(isGithubActions({ GITHUB_ACTIONS: "true" } as NodeJS.ProcessEnv)).toBe(true);
    expect(isGithubActions({} as NodeJS.ProcessEnv)).toBe(false);
  });
});
