import { describe, expect, it } from "vitest";
import { REASONING_HEADROOM, withReasoningHeadroom } from "./adapters";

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
