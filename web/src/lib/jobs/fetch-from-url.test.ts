import { afterEach, describe, expect, it, vi } from "vitest";
import { extractPostingFromHtml } from "./posting-html";

const blank = { title: "", company: "", location: "Not specified", description: "", workplaceType: null };

describe("extractPostingFromHtml", () => {
  it("reads a Schema.org JobPosting from JSON-LD", () => {
    const ld = {
      "@graph": [
        {
          "@type": "JobPosting",
          title: "Backend Engineer",
          hiringOrganization: { name: "Acme" },
          jobLocation: { address: { addressLocality: "Singapore", addressCountry: "SG" } },
          jobLocationType: "TELECOMMUTE",
          description: "<p>Build <strong>APIs</strong></p>",
        },
      ],
    };
    const html = `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><h1>Ignored</h1></body></html>`;
    const out = extractPostingFromHtml(html, blank);
    expect(out).toMatchObject({ title: "Backend Engineer", company: "Acme", location: "Singapore, SG", workplaceType: "remote" });
    expect(out.description).toContain("APIs");
  });

  it("falls back to the page and keeps fields the user typed", () => {
    const html = `<html><head><title>Data Analyst | Jobs</title><meta property="og:site_name" content="Globex"></head>
      <body><nav>menu</nav><main><p>Analyse things</p></main></body></html>`;
    const out = extractPostingFromHtml(html, { ...blank, company: "Typed Co" });
    expect(out.title).toBe("Data Analyst");
    expect(out.company).toBe("Typed Co");
    expect(out.description).toContain("Analyse things");
    expect(out.description).not.toContain("menu");
  });
});

describe("fetchJobFromUrl", () => {
  afterEach(() => vi.resetModules());

  it("returns the hints unchanged without a URL", async () => {
    const { fetchJobFromUrl } = await import("./fetch-from-url");
    await expect(fetchJobFromUrl("", { title: " Dev ", description: "Text" })).resolves.toEqual({
      jobId: "",
      provider: "imported",
      title: "Dev",
      company: "",
      location: "Not specified",
      description: "Text",
      workplaceType: null,
    });
  });

  it("refuses private addresses", async () => {
    const { fetchJobFromUrl } = await import("./fetch-from-url");
    const { UnsafeUrlError } = await import("@/lib/net/safe-fetch");
    await expect(fetchJobFromUrl("http://127.0.0.1/job")).rejects.toBeInstanceOf(UnsafeUrlError);
  });
});
