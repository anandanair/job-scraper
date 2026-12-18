import { describe, expect, it } from "vitest";
import { countResumeEdits, describeResumeEdits } from "./resumeEdits";

describe("countResumeEdits", () => {
  it("counts hidden, pinned and noted items across sections", () => {
    const counts = countResumeEdits({
      experience: [
        { hidden: true, context_notes: "led the rewrite" },
        { pinned: true, context_notes: "  " },
      ],
      projects: [{ hidden: true }],
      custom_sections: [{ id: "a", title: "Awards", layout: "entries", entries: [{ title: "x", pinned: true }] }],
      hidden_sections: ["summary"],
    } as never);
    expect(counts).toEqual({ hidden: 3, pinned: 2, notes: 1 });
    expect(describeResumeEdits(counts)).toBe("3 hidden items, 2 pinned items, 1 note");
    expect(describeResumeEdits(countResumeEdits(null))).toBe("");
  });
});
