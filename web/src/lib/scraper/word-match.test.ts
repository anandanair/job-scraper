import { expect, it } from "vitest";
import { hasWordBoundaryMatch } from "./word-match";

it("matches whole words and symbol tokens only", () => {
  expect(hasWordBoundaryMatch("maintenance engineer", "ai")).toBe(false);
  expect(hasWordBoundaryMatch("google cloud engineer", "go")).toBe(false);
  expect(hasWordBoundaryMatch("senior ai engineer", "ai")).toBe(true);
  expect(hasWordBoundaryMatch("c++ developer", "c++")).toBe(true);
});
