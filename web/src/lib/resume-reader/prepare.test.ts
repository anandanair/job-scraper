import { describe, expect, it } from "vitest";
import { buildAiView, createVault, maskText, prepareLines, unmaskText, vaultValues } from "./prepare";
import type { PdfLine } from "./pdfLines";

describe("maskText / unmaskText", () => {
  it("masks email, phone, links and street address and restores them", () => {
    const vault = createVault();
    const original =
      "me.dev@gmail.com | +65 9123 4567 | https://linkedin.com/in/me | github.com/me | 12 Orchard Road, Singapore";
    const masked = maskText(original, vault);
    expect(masked).not.toContain("gmail");
    expect(masked).not.toContain("9123");
    expect(masked).not.toContain("linkedin.com");
    expect(masked).not.toContain("github.com");
    expect(masked).not.toContain("Orchard");
    expect(masked).toContain("[EMAIL_1]");
    expect(masked).toContain("[PHONE_1]");
    expect(masked).toContain("Singapore");
    expect(unmaskText(masked, vault)).toBe(original);
  });

  it("does not mask years, date ranges or tech names", () => {
    const vault = createVault();
    const text = "Jan 2019 - 2021 · 2018 – 2020 · Node.js, Vue.js · 01.2020 · 40% faster";
    expect(maskText(text, vault)).toBe(text);
    expect(vault.values.size).toBe(0);
  });

  it("reuses the same token for repeated values", () => {
    const vault = createVault();
    const a = maskText("me@x.com", vault);
    const b = maskText("contact: me@x.com", vault);
    expect(a).toBe("[EMAIL_1]");
    expect(b).toBe("contact: [EMAIL_1]");
    expect(vaultValues(vault, "EMAIL")).toEqual(["me@x.com"]);
  });
});

describe("prepareLines / buildAiView", () => {
  const line = (text: string, fontSize = 10, links: string[] = []): PdfLine => ({ page: 1, text, fontSize, y: 0, links });

  it("numbers lines, hints headings, shortens long lines and masks contact", () => {
    const { lines, vault } = prepareLines([
      line("Jane Doe", 18),
      line("jane@doe.com | +1 (415) 555-0199"),
      line("EXPERIENCE", 10),
      line("• " + "Led the migration of forty legacy services to a new platform with zero downtime across regions"),
      line("Portfolio", 10, ["https://jane.dev"]),
    ]);
    const view = buildAiView(lines);
    expect(view).toContain("L1 # Jane Doe");
    expect(view).toContain("L2 [EMAIL_1] | [PHONE_1]");
    expect(view).toContain("L3 # EXPERIENCE");
    expect(view).toMatch(/L4 • Led the migration .*…/);
    expect(view).not.toContain("jane@doe.com");
    expect(lines[3].text.endsWith("regions")).toBe(true);
    expect(vaultValues(vault, "LINK")).toContain("https://jane.dev");
  });
});
