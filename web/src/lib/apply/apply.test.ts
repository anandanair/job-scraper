import { afterEach, describe, expect, it, vi } from "vitest";
import { LostConnectionError, recordApply, tailorResume, undoJobApplied } from "./actions";
import { jobFormUrl } from "./job-link";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(status: number, body: unknown) {
  const mock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", mock);
  return mock;
}

describe("jobFormUrl", () => {
  it("prefers the job's own form", () => {
    expect(jobFormUrl({ job_id: "1", provider: "linkedin", application_url: "https://x.test/apply" })).toBe("https://x.test/apply");
  });
  it.each([
    ["careers_future", "https://www.mycareersfuture.gov.sg/job/1"],
    ["remote_ok", "https://remoteok.com/remote-jobs/1"],
    ["linkedin", "https://www.linkedin.com/jobs/view/1"],
  ])("falls back to the %s page", (provider, url) => {
    expect(jobFormUrl({ job_id: "1", provider, application_url: "not a link" })).toBe(url);
  });
});

describe("undoJobApplied", () => {
  it.each([
    ["resume_generated", "resume_generated"],
    ["new", "new"],
    ["applied", "new"],
    [null, "new"],
  ])("from %s goes back to %s", async (previous, expected) => {
    const fetchMock = stubFetch(200, {});
    await undoJobApplied("1", previous);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ status: expected, application_date: null });
  });
});

describe("failures", () => {
  it("shows the real reason a resume couldn't be made", async () => {
    stubFetch(500, { error: "Failed to customize resume", details: "Daily AI limit reached" });
    await expect(tailorResume("1")).rejects.toThrow("Daily AI limit reached");
  });
  it("tells a lost connection apart from a real failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(tailorResume("1")).rejects.toBeInstanceOf(LostConnectionError);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>524</html>", { status: 524 })));
    await expect(tailorResume("1")).rejects.toBeInstanceOf(LostConnectionError);
  });
  it("doesn't fail an application when only the goal didn't save", async () => {
    stubFetch(500, { error: "nope" });
    await expect(recordApply()).resolves.toBeNull();
  });
});
