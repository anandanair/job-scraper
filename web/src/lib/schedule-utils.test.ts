import { describe, expect, it } from "vitest";
import { isValidTimezone } from "./schedule-utils";

describe("isValidTimezone", () => {
  it("validates IANA zones", () => {
    expect(isValidTimezone("Asia/Singapore")).toBe(true);
    expect(isValidTimezone("Mars/Olympus")).toBe(false);
    expect(isValidTimezone("")).toBe(false);
  });
});
