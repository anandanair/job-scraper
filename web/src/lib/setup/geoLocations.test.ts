import { describe, expect, it } from "vitest";
import { resolveGeoLocation } from "./geoLocations";

const US = "103644278";
const SG = "102454443";

describe("resolveGeoLocation", () => {
  it("matches presets and exact aliases", () => {
    expect(resolveGeoLocation("Singapore").geoId).toBe(SG);
    expect(resolveGeoLocation("US").geoId).toBe(US);
    expect(resolveGeoLocation("usa").geoId).toBe(US);
  });

  it("matches longer aliases as whole words", () => {
    expect(resolveGeoLocation("London, UK").name).toBe(resolveGeoLocation("United Kingdom").name);
    expect(resolveGeoLocation("Bangalore, Karnataka").name).toBe(resolveGeoLocation("Bengaluru").name);
  });

  it.each(["San Francisco, CA", "Chicago", "Austin", "Berlin", "Dublin", "Jakarta, Indonesia", "Manila, Philippines"])(
    "does not map %s to India or Canada via 2-letter substrings",
    (place) => {
      const r = resolveGeoLocation(place);
      expect(r.name).not.toBe(resolveGeoLocation("India").name);
      expect(r.name).not.toBe(resolveGeoLocation("Canada").name);
    }
  );

  it("keeps a location-specific Geo ID instead of a fuzzy preset match", () => {
    const r = resolveGeoLocation("London, Ontario", "100025096");
    expect(r).toEqual({ name: "London, Ontario", geoId: "100025096", isPreset: false });
  });

  it("drops the stale Singapore Geo ID for non-Singapore custom locations", () => {
    expect(resolveGeoLocation("Lisbon, Portugal", SG).geoId).toBe("");
  });

  it("defaults to Singapore for empty input", () => {
    expect(resolveGeoLocation("").geoId).toBe(SG);
  });
});
