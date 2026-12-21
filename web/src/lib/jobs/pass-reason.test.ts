import { describe, expect, it } from "vitest";
import { applyPassReasonRules } from "./pass-reason";

describe("applyPassReasonRules", () => {
  it("accepts known reasons and null, refuses others", () => {
    expect(applyPassReasonRules({ pass_reason: "too_senior" })).toBeNull();
    expect(applyPassReasonRules({ pass_reason: null })).toBeNull();
    expect(applyPassReasonRules({ pass_reason: "boring" })).toBe("Unknown pass reason");
  });

  it("clears the reason when interest changes away from passed", () => {
    const undo: { is_interested: boolean | null; pass_reason?: unknown } = { is_interested: null };
    applyPassReasonRules(undo);
    expect(undo.pass_reason).toBeNull();
    const pass: { is_interested: boolean; pass_reason?: unknown } = { is_interested: false };
    applyPassReasonRules(pass);
    expect(pass).not.toHaveProperty("pass_reason");
  });
});
