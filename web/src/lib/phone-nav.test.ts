import { describe, expect, it } from "vitest";
import { activePhoneTab, isPhoneFullScreen } from "./phone-nav";

describe("activePhoneTab", () => {
  it.each([
    ["/", "home"],
    ["/sort", "home"],
    ["/jobs", "jobs"],
    ["/jobs/matches", "jobs"],
    ["/jobs/maybe", "jobs"],
    ["/jobs/4123", "jobs"],
    ["/jobs/applied", "applied"],
    ["/jobs/applied/4123", "applied"],
    ["/resume-studio", "more"],
    ["/settings", "more"],
    ["/analytics", "more"],
  ] as const)("%s → %s", (path, tab) => expect(activePhoneTab(path)).toBe(tab));
});

describe("isPhoneFullScreen", () => {
  it("covers sorting, a job and applying", () => {
    for (const p of ["/sort", "/jobs/4123", "/jobs/4123/apply", "/jobs/4123/resumes/9"]) {
      expect(isPhoneFullScreen(p)).toBe(true);
    }
  });
  it("keeps the bars on lists and other pages", () => {
    for (const p of ["/", "/jobs", "/jobs/matches", "/jobs/maybe", "/jobs/interested", "/jobs/tailored", "/jobs/applied", "/settings"]) {
      expect(isPhoneFullScreen(p)).toBe(false);
    }
  });
});
