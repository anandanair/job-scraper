import { afterEach, expect, it, vi } from "vitest";
import { fetchGreenhouseJobDetails } from "./ats-boards";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("leaves no HTML tags in Greenhouse descriptions, though Greenhouse sends them escaped", async () => {
  const content = "&lt;h2&gt;Who we are&lt;/h2&gt;&lt;p&gt;Nurses &amp;amp; carers&lt;/p&gt;";
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: 1, title: "Ward Nurse", content }))));
  expect((await fetchGreenhouseJobDetails("acme", "1"))?.description).toBe("## Who we are\n\nNurses & carers");
});
