import { describe, expect, it } from "vitest";
import { shortSalary, realValue } from "./job-format";
import { swipeAction } from "./swipe";

describe("swipeAction", () => {
  it.each([
    [130, 390, 600, "keep"],
    [-130, 390, 600, "pass"],
    [60, 390, 120, "keep"],
    [-60, 390, 120, "pass"],
    [60, 390, 600, null],
    [20, 390, 50, null],
    [0, 390, 900, null],
  ] as const)("%ipx on a %ipx card in %ims → %s", (dx, width, ms, expected) => {
    expect(swipeAction(dx, width, ms)).toBe(expected);
  });
});

describe("job details in short", () => {
  it("shortens pay", () => {
    expect(shortSalary({ salary_min: 6000, salary_max: 8500, salary_currency: "SGD" })).toBe("SGD 6k–8.5k");
    expect(shortSalary({ salary_min: 45, salary_max: null, salary_currency: null })).toBe("45");
    expect(shortSalary({ salary_min: null, salary_max: null, salary_currency: "SGD" })).toBeNull();
  });
  it("treats placeholders as empty", () => {
    expect(realValue("Not Specified")).toBeNull();
    expect(realValue("")).toBeNull();
    expect(realValue("Berlin")).toBe("Berlin");
  });
});
