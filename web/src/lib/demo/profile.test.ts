import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cookieState: { value: string | undefined; throws: boolean } = { value: undefined, throws: false };

vi.mock("next/headers", () => ({
  cookies: async () => {
    if (cookieState.throws) throw new Error("cookies() was called outside a request scope");
    return { get: (name: string) => (name === "shortlisted_demo" && cookieState.value ? { value: cookieState.value } : undefined) };
  },
}));

import { resolveDbProfile, runWithProfile } from "./profile";
import { profileRoutingFetch } from "./routingFetch";
import { withRealAiSettings, withoutAiSettings } from "./aiSettings";
import { getHostInfoPath, getLocalDbDir, getLocalDbRoot } from "@/lib/db/local/paths";
import { isDemoCookieValue } from "./cookie";

beforeEach(() => {
  cookieState.value = undefined;
  cookieState.throws = false;
  vi.stubEnv("VERCEL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("resolveDbProfile", () => {
  it("is real without the cookie and demo with it", async () => {
    expect(await resolveDbProfile()).toBe("real");
    cookieState.value = "1";
    expect(await resolveDbProfile()).toBe("demo");
  });

  it("ignores other cookie values", async () => {
    cookieState.value = "true";
    expect(await resolveDbProfile()).toBe("real");
    expect(isDemoCookieValue("1")).toBe(true);
    expect(isDemoCookieValue("0")).toBe(false);
  });

  it("falls back to real outside a request (workers, timers, cache scopes)", async () => {
    cookieState.throws = true;
    expect(await resolveDbProfile()).toBe("real");
  });

  it("lets runWithProfile override the cookie, through awaits", async () => {
    cookieState.value = "1";
    const inner = await runWithProfile("real", async () => {
      await new Promise((r) => setTimeout(r, 1));
      return resolveDbProfile();
    });
    expect(inner).toBe("real");
    cookieState.throws = true;
    expect(await runWithProfile("demo", () => resolveDbProfile())).toBe("demo");
  });

  it("runs a lazy result (like a supabase-js query) inside the context", async () => {
    let seen: string | undefined;
    // Like a supabase-js builder: nothing runs until something calls then().
    const lazy: PromiseLike<string> = {
      then: (onFulfilled, onRejected) =>
        resolveDbProfile()
          .then((p) => (seen = p))
          .then(onFulfilled, onRejected),
    };
    expect(await runWithProfile("demo", () => lazy)).toBe("demo");
    expect(seen).toBe("demo");
  });

  it("is always real on hosted deployments", async () => {
    vi.stubEnv("VERCEL", "1");
    cookieState.value = "1";
    expect(await resolveDbProfile()).toBe("real");
    expect(await runWithProfile("demo", () => resolveDbProfile())).toBe("real");
  });
});

describe("profileRoutingFetch", () => {
  it("sends demo requests to the demo fetch and the rest to the real one", async () => {
    const real = vi.fn(async () => new Response("real"));
    const demo = vi.fn(async () => new Response("demo"));
    let profile: "real" | "demo" = "real";
    const routed = profileRoutingFetch(real, { resolveProfile: async () => profile, demoFetch: () => demo });

    expect(await (await routed("https://x.supabase.co/rest/v1/jobs")).text()).toBe("real");
    profile = "demo";
    expect(await (await routed("https://x.supabase.co/rest/v1/jobs", { method: "GET" })).text()).toBe("demo");
    expect(demo).toHaveBeenCalledWith("https://x.supabase.co/rest/v1/jobs", { method: "GET" });
    expect(real).toHaveBeenCalledTimes(1);
  });
});

describe("AI settings in demo mode", () => {
  it("takes every AI setting from the real row", () => {
    const merged = withRealAiSettings(
      { id: "demo", llm_provider: "gemini", llm_api_key: null, daily_apply_goal: 3 },
      { llm_provider: "anthropic", llm_model: "m", llm_api_key: "secret" }
    );
    expect(merged).toMatchObject({ id: "demo", llm_provider: "anthropic", llm_model: "m", llm_api_key: "secret", daily_apply_goal: 3 });
  });

  it("has no key when there are no real settings", () => {
    expect(withRealAiSettings({ llm_api_key: "leftover", sorter_api_key: "leftover" }, null)).toEqual({ llm_api_key: null, sorter_api_key: null });
  });

  it("drops AI settings from demo writes", () => {
    expect(withoutAiSettings({ llm_api_key: "k", sorter_api_key: "s", sorter_provider: "google", llm_provider: "openai", daily_apply_goal: 4 })).toEqual({ daily_apply_goal: 4 });
  });
});

describe("local database paths per profile", () => {
  it("keeps the demo database in its own folder", () => {
    const realRoot = getLocalDbRoot("real");
    expect(getLocalDbRoot("demo")).toBe(path.join(realRoot, "demo"));
    expect(getLocalDbDir("demo")).toBe(path.join(realRoot, "demo", "db"));
    expect(getHostInfoPath("demo")).toBe(path.join(realRoot, "demo", "db-host.json"));
    expect(getLocalDbDir()).toBe(path.join(realRoot, "db"));
  });

  it("defaults to the profile the process was started for", () => {
    vi.stubEnv("SHORTLISTED_DB_PROFILE", "demo");
    expect(getLocalDbRoot()).toBe(getLocalDbRoot("demo"));
  });
});
