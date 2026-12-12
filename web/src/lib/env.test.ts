import { describe, expect, it } from "vitest";
import { mergeEnvContent, parseEnv, serializeEnvValue } from "./env";

describe("parseEnv", () => {
  it("keeps values that contain '=' and handles quotes, export and comments", () => {
    const parsed = parseEnv(
      ['# c', 'export A="x=y"', "B='q\"z'", "C=plain # trailing", 'D="line\\nnext"', "BAD LINE", "=nokey"].join("\n")
    );
    expect(parsed).toEqual({ A: "x=y", B: 'q"z', C: "plain", D: "line\nnext" });
  });
});

describe("mergeEnvContent", () => {
  it("replaces managed keys, keeps user variables and removes null keys", () => {
    const merged = mergeEnvContent("# hi\nPORT=4000\nOLD=1\nKEEP=2\n", { OLD: null, PORT: "5000", NEW: "n" });
    expect(parseEnv(merged)).toEqual({ PORT: "5000", KEEP: "2", NEW: "n" });
    expect(merged.startsWith("# hi\n")).toBe(true);
  });

  it("escapes values so they cannot inject extra variables", () => {
    const merged = mergeEnvContent("", { KEY: 'a"b\nINJECTED=1' });
    expect(parseEnv(merged)).toEqual({ KEY: 'a"b\nINJECTED=1' });
    expect(serializeEnvValue("back\\slash")).toBe('"back\\\\slash"');
  });
});
