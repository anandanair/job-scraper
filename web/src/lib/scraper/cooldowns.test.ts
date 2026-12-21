import { afterEach, describe, expect, it } from "vitest";
import {
  BLOCK_BASE_MS,
  BLOCK_MAX_MS,
  THROTTLE_BASE_MS,
  THROTTLE_MAX_MS,
  clearMemoryCooldowns,
  cooldownDurationMs,
  cooldownKey,
  currentEnvironment,
  getCooldown,
  recordBlock,
  recordClean,
} from "./cooldowns";

const HOUR = 3_600_000;

describe("cooldownDurationMs", () => {
  it("doubles the slow-down pause per repeat, up to the cap", () => {
    expect(cooldownDurationMs("throttled", 1)).toBe(THROTTLE_BASE_MS);
    expect(cooldownDurationMs("throttled", 2)).toBe(2 * THROTTLE_BASE_MS);
    expect(cooldownDurationMs("throttled", 3)).toBe(4 * THROTTLE_BASE_MS);
    expect(cooldownDurationMs("throttled", 10)).toBe(THROTTLE_MAX_MS);
    expect(cooldownDurationMs("soft_empty", 1)).toBe(THROTTLE_BASE_MS);
  });

  it("honours a longer Retry-After", () => {
    expect(cooldownDurationMs("throttled", 1, 3 * HOUR)).toBe(3 * HOUR);
    expect(cooldownDurationMs("throttled", 1, 60_000)).toBe(THROTTLE_BASE_MS);
    expect(cooldownDurationMs("throttled", 1, 48 * HOUR)).toBe(THROTTLE_MAX_MS);
  });

  it("pauses much longer after a hard block or sign-in wall", () => {
    expect(cooldownDurationMs("blocked", 1)).toBe(BLOCK_BASE_MS);
    expect(cooldownDurationMs("authwall", 2)).toBe(2 * BLOCK_BASE_MS);
    expect(cooldownDurationMs("blocked", 5)).toBe(BLOCK_MAX_MS);
  });
});

describe("environment keys", () => {
  it("keeps GitHub runs apart from this computer", () => {
    expect(currentEnvironment({ GITHUB_ACTIONS: "true" })).toBe("github");
    expect(currentEnvironment({})).toBe("local");
    expect(cooldownKey("linkedin", "github")).toBe("linkedin:github");
  });
});

describe("recording pauses (no database: kept in memory)", () => {
  afterEach(() => clearMemoryCooldowns());
  const now = Date.parse("2026-12-21T10:00:00Z");

  it("starts a pause, lengthens it on a repeat, and resets after a clean run", async () => {
    const first = await recordBlock(null, "linkedin", "throttled", 429, null, now);
    expect(first.getTime()).toBe(now + THROTTLE_BASE_MS);

    const active = await getCooldown(null, "linkedin", now + 1000);
    expect(active?.state).toBe("throttled");
    expect(active?.strikes).toBe(1);
    expect(await getCooldown(null, "linkedin", first.getTime() + 1)).toBeNull();

    const second = await recordBlock(null, "linkedin", "throttled", 429, null, now);
    expect(second.getTime()).toBe(now + 2 * THROTTLE_BASE_MS);

    await recordClean(null, "linkedin");
    const third = await recordBlock(null, "linkedin", "throttled", 429, null, now);
    expect(third.getTime()).toBe(now + THROTTLE_BASE_MS);
  });

  it("has no pause before any block", async () => {
    expect(await getCooldown(null, "linkedin", now)).toBeNull();
  });
});
