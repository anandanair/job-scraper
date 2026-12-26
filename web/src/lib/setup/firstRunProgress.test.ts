import { describe, expect, it } from "vitest";
import { formatTimeLeft, formatTimeLeftShort, readFirstRunProgress } from "./firstRunProgress";

describe("formatTimeLeft", () => {
  it("rounds to minutes and says when it's almost done", () => {
    expect(formatTimeLeft(0)).toBe("Taking a bit longer");
    expect(formatTimeLeft(-5)).toBe("Taking a bit longer");
    expect(formatTimeLeft(45_000)).toBe("Less than a minute left");
    expect(formatTimeLeft(150_000)).toBe("~3 min left");
    expect(formatTimeLeftShort(0)).toBe("A bit longer");
    expect(formatTimeLeftShort(30_000)).toBe("< 1 min");
    expect(formatTimeLeftShort(240_000)).toBe("~4 min");
  });
});

describe("readFirstRunProgress", () => {
  it("reads progress from run metrics and rejects anything else", () => {
    expect(readFirstRunProgress(null)).toBeNull();
    expect(readFirstRunProgress({ jobs_saved: 3 })).toBeNull();
    expect(readFirstRunProgress({ progress: { sites: "nope" } })).toBeNull();
    const progress = { sites: [], saved: 1 };
    // Older runs have no item list: it reads as empty
    expect(readFirstRunProgress({ progress })).toEqual({ ...progress, items: [] });
  });
});
