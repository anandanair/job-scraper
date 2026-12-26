import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppSettings } from "@/types";

const state = vi.hoisted(() => ({
  saved: {} as Record<string, unknown>,
  written: null as Record<string, unknown> | null,
  phone: false,
  demo: false,
  load: vi.fn(),
}));

vi.mock("@/lib/supabase/queries", () => ({
  getAppSettings: async () => state.saved,
  updateAppSettings: async (body: Record<string, unknown>) => {
    state.written = body;
    return { ...state.saved, ...body };
  },
}));
vi.mock("@/lib/phone-access/secret", () => ({ isPhoneRequest: () => state.phone }));
vi.mock("@/lib/demo/profile", () => ({ isDemoRequest: async () => state.demo }));
vi.mock("@/lib/sorter", async (original) => ({ ...(await original<object>()), loadSorter: state.load }));

import { GET, POST } from "./route";
import { POST as testSorter } from "./test-sorter/route";
import { SorterError } from "@/lib/sorter";

const send = (handler: (r: Request) => Promise<Response>, body: object) =>
  handler(new Request("http://localhost/api/settings", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  const saved: Partial<AppSettings> = { llm_provider: "gemini", llm_model: "m", llm_api_key: "main-key-1111", sorter_provider: "google", sorter_api_key: "sorter-key-2222" };
  Object.assign(state, { saved, written: null, phone: false, demo: false });
  state.load.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the saved sorter key", () => {
  it("is never sent to the browser", async () => {
    const texts = [await (await GET()).text(), await (await send(POST, { sorter_api_key: "new-key-3333" })).text()];
    for (const text of texts) expect(text).not.toMatch(/key-\d/);
    expect(texts[1]).toContain("••••3333");
    expect(state.written).toEqual({ sorter_api_key: "new-key-3333" });
  });

  it("stays when the field is blank and goes when it is null", async () => {
    await send(POST, { sorter_api_key: " ", sorter_api_key_set: true, sorter_api_key_hint: "x", sorter_provider: "main" });
    expect(state.written).toEqual({ sorter_provider: "main" });
    await send(POST, { sorter_api_key: null });
    expect(state.written).toEqual({ sorter_api_key: null });
  });

  it("refuses an unknown sorter", async () => {
    expect((await send(POST, { sorter_provider: "other" })).status).toBe(400);
    expect(state.written).toBeNull();
  });

  it("can't be changed or removed from a phone", async () => {
    state.phone = true;
    for (const change of [{ sorter_api_key: "phone-key" }, { sorter_api_key: null }, { sorter_provider: "main" }]) {
      expect((await send(POST, change)).status).toBe(403);
    }
    expect((await send(POST, { sorter_api_key: "", sorter_provider: "google", daily_apply_goal: 4 })).status).toBe(200);
    expect(state.written).toEqual({ daily_apply_goal: 4 });
  });

  it("isn't stored by a demo", async () => {
    state.demo = true;
    await send(POST, { sorter_api_key: "demo-key", sorter_provider: "main", daily_apply_goal: 4 });
    expect(state.written).toEqual({ daily_apply_goal: 4 });
  });
});

describe("testing the sorter key", () => {
  it("tries the typed key, or the saved one, with a made-up person", async () => {
    const sortTitles = vi.fn(async () => ({ done: new Map([["test", 0.9]]), failed: new Map(), stopped: null }));
    state.load.mockReturnValue({ id: "google", sortTitles });
    expect(await (await send(testSorter, { provider: "google", apiKey: " typed " })).json()).toMatchObject({ success: true, sorter: "google" });
    await send(testSorter, {});
    expect(state.load.mock.calls.map(([s, o]) => [s.sorter_api_key, o])).toEqual([
      ["typed", { tryAgain: false }],
      ["sorter-key-2222", { tryAgain: false }],
    ]);
    expect(sortTitles).toHaveBeenCalledWith(expect.stringContaining("Baker"), [expect.objectContaining({ title: "Pastry Chef" })]);
  });

  it("says in plain words what is wrong, without the provider's own text", async () => {
    const stopped = new SorterError("bad_key", "API key sorter-key-2222 invalid");
    state.load.mockReturnValue({ id: "google", sortTitles: async () => ({ done: new Map(), failed: new Map(), stopped }) });
    const answer = await (await send(testSorter, {})).json();
    expect(answer).toEqual({ success: false, kind: "bad_key", error: expect.stringContaining("no working key") });
  });
});
