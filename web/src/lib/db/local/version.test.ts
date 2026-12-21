import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { compareVersions, PGLITE_VERSION } from "./version";

describe("PGLITE_VERSION", () => {
  it("matches the exact version pinned in package.json", () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../../package.json"), "utf-8"));
    expect(pkg.dependencies["@electric-sql/pglite"]).toBe(PGLITE_VERSION);
  });

  it("matches the installed package", () => {
    const installed = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, "../../../../node_modules/@electric-sql/pglite/package.json"), "utf-8")
    );
    expect(installed.version).toBe(PGLITE_VERSION);
  });
});

describe("compareVersions", () => {
  it("orders numerically", () => {
    expect(compareVersions("0.6.3", "0.6.3")).toBe(0);
    expect(compareVersions("0.6.10", "0.6.3")).toBeGreaterThan(0);
    expect(compareVersions("0.5.9", "0.6.0")).toBeLessThan(0);
  });
});
