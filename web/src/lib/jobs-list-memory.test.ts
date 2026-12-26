import { beforeEach, describe, expect, it } from "vitest";
import type { Job } from "@/types";
import type { JobsTabCounts } from "@/lib/supabase/queries";
import { listKey, recallList, rememberList, setGoneFromList, updateRememberedJob } from "./jobs-list-memory";

const job = (id: string) => ({ job_id: id, job_title: id }) as Job;
const key = listKey("new", new URLSearchParams("query=nurse"));

beforeEach(() => {
  rememberList({
    key,
    openedId: "b",
    jobs: ["a", "b", "c"].map(job),
    total: 40,
    counts: {} as JobsTabCounts,
    scrollTop: 900,
  });
});

describe("listKey", () => {
  it("ignores the opened job, the page and the order", () => {
    expect(listKey("new", new URLSearchParams("page=1&selectedJobId=x&query=nurse"))).toBe(key);
    expect(listKey("new", new URLSearchParams("a=1&b=2"))).toBe(listKey("new", new URLSearchParams("b=2&a=1")));
  });
  it("differs per list and filter", () => {
    expect(listKey("tailored", new URLSearchParams("query=nurse"))).not.toBe(key);
    expect(listKey("new", new URLSearchParams())).not.toBe(key);
  });
});

describe("going back to the list", () => {
  it("brings back every loaded job and the scroll position", () => {
    const list = recallList(key, "b");
    expect(list?.jobs.map((j) => j.job_id)).toEqual(["a", "b", "c"]);
    expect(list?.scrollTop).toBe(900);
  });
  it("starts fresh when it isn't a return from that job", () => {
    expect(recallList(key, null)).toBeNull();
    expect(recallList(key, "a")).toBeNull();
    expect(recallList(listKey("new", new URLSearchParams()), "b")).toBeNull();
  });
  it("leaves out jobs dealt with, until that is undone", () => {
    setGoneFromList("b");
    expect(recallList(key, "b")).toMatchObject({ total: 39, jobs: [{ job_id: "a" }, { job_id: "c" }] });
    setGoneFromList("b", false);
    expect(recallList(key, "b")).toMatchObject({ total: 40 });
    expect(recallList(key, "b")?.jobs).toHaveLength(3);
  });
  it("leaves out a job moved to the other list, until that is undone", () => {
    updateRememberedJob("b", { job_state: "maybe" });
    expect(recallList(key, "b")?.jobs.map((j) => j.job_id)).toEqual(["a", "c"]);
    updateRememberedJob("b", { job_state: "new" });
    expect(recallList(key, "b")?.jobs).toHaveLength(3);
  });
  it("shows what changed on the job", () => {
    updateRememberedJob("b", { customized_resume_id: "r1" });
    updateRememberedJob("b", { total_score: 88 });
    expect(recallList(key, "b")?.jobs[1]).toMatchObject({ customized_resume_id: "r1", total_score: 88 });
  });
});
