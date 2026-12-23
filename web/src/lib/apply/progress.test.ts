import { describe, expect, it } from "vitest";
import { isTailoring, parseApplyProgress, TAILORING_TIMEOUT_MS, updateApplyProgress } from "./progress";

const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;
const job = (id: string) => ({ job_id: id, job_title: `Job ${id}`, company: "Acme" });

describe("apply progress", () => {
  it("adds a job, keeps earlier answers and moves it to the front", () => {
    let list = updateApplyProgress([], job("a"), { copied: ["email"] }, NOW);
    list = updateApplyProgress(list, job("b"), { openedForm: true }, NOW + 1);
    list = updateApplyProgress(list, job("a"), { openedForm: true }, NOW + 2);
    expect(list.map((e) => e.jobId)).toEqual(["a", "b"]);
    expect(list[0]).toMatchObject({ copied: ["email"], openedForm: true, title: "Job a", company: "Acme" });
  });

  it("keeps at most 20 jobs", () => {
    let list = updateApplyProgress([], job("0"), {}, NOW);
    for (let i = 1; i < 30; i++) list = updateApplyProgress(list, job(String(i)), {}, NOW + i);
    expect(list).toHaveLength(20);
    expect(list[0].jobId).toBe("29");
  });

  it("drops entries older than two weeks and anything broken", () => {
    const list = [
      ...updateApplyProgress([], job("old"), {}, NOW - 15 * DAY),
      ...updateApplyProgress([], job("ok"), {}, NOW - 13 * DAY),
      null,
      { jobId: 5 },
    ];
    expect(parseApplyProgress(JSON.stringify(list), NOW).map((e) => e.jobId)).toEqual(["ok"]);
    expect(parseApplyProgress("{not json", NOW)).toEqual([]);
    expect(parseApplyProgress('{"a":1}', NOW)).toEqual([]);
    expect(parseApplyProgress(null, NOW)).toEqual([]);
  });

  it("stops waiting for a resume after a while", () => {
    const [entry] = updateApplyProgress([], job("a"), { tailoringSince: NOW }, NOW);
    expect(isTailoring(entry, NOW + 1000)).toBe(true);
    expect(isTailoring(entry, NOW + TAILORING_TIMEOUT_MS)).toBe(false);
    expect(isTailoring(null, NOW)).toBe(false);
  });
});
