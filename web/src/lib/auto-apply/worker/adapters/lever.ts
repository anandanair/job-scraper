import { Page } from "playwright-core";
import { NormalizedFormField } from "@/types";
import {
  AtsAdapter,
  ExtractedRawField,
  StepBlockerDetection,
  SubmitOutcomeDetection,
} from "../../types";
import {
  extractStandardFieldsFromPage,
  fillNormalizedFieldGeneric,
  sleep,
  uploadAndVerifyFile,
} from "../dom-helpers";

export const leverAdapter: AtsAdapter = {
  id: "lever",

  matches(url: string, pageHtmlOrTitle = ""): boolean {
    const u = url.toLowerCase();
    return u.includes("lever.co") || /powered by lever/i.test(pageHtmlOrTitle);
  },

  async detectBlockers(page: Page): Promise<StepBlockerDetection> {
    // Navigate from posting view to /apply if needed
    const hasApplyForm = (await page.locator('form.application-form, input[name="name"]').count()) > 0;
    if (!hasApplyForm) {
      const applyLink = page.locator('a[href*="/apply"], a.postings-btn:has-text("Apply")').first();
      if ((await applyLink.count()) > 0) {
        await applyLink.click().catch(() => {});
        await sleep(1800);
      } else if (!page.url().endsWith("/apply")) {
        await page.goto(page.url().replace(/\/$/, "") + "/apply", { waitUntil: "domcontentloaded" }).catch(() => {});
        await sleep(1800);
      }
    }

    const state = await page.evaluate(() => {
      const lower = (document.body?.innerText || "").toLowerCase();
      const closed = /no longer accepting|position is closed|posting is closed|not found/i.test(lower);
      const captcha = Boolean(
        document.querySelector('iframe[src*="hcaptcha"][title*="challenge" i], iframe[src*="recaptcha"][title*="challenge" i]')
      );
      return { closed, captcha };
    }).catch(() => ({ closed: false, captcha: false }));

    if (state.closed) {
      return { blocked: true, blockerType: "closed_posting", message: "This Lever job posting is closed." };
    }
    if (state.captcha) {
      return {
        blocked: true,
        blockerType: "captcha",
        message: "Lever displayed an interactive CAPTCHA challenge. Complete it in the browser tab, then resume.",
      };
    }
    return { blocked: false };
  },

  async extractPageText(page: Page): Promise<string> {
    return await page.evaluate(() => document.body?.innerText || "").catch(() => "");
  },

  async extractStepInfo(): Promise<{ stepIndex: number; stepLabel: string; isFinalReviewStep: boolean }> {
    return { stepIndex: 0, stepLabel: "Lever Application Form", isFinalReviewStep: true };
  },

  async extractVisibleFields(page: Page): Promise<ExtractedRawField[]> {
    await page.locator('input[name="name"]').first().waitFor({ timeout: 8000 }).catch(() => {});
    return await extractStandardFieldsFromPage(page, "form, .application-page, main");
  },

  async fillField(page: Page, field: NormalizedFormField) {
    return await fillNormalizedFieldGeneric(page, field, { humanPace: false });
  },

  async uploadDocuments(page: Page, docs) {
    const warnings: string[] = [];
    let resumeUploaded = false;
    let coverLetterUploaded = false;

    const resumeLocator = page.locator('input[type="file"]').first();
    const resVerify = await uploadAndVerifyFile(page, resumeLocator, docs.resumePdfPath);
    resumeUploaded = resVerify.landed;
    if (!resVerify.landed && resVerify.error) warnings.push(resVerify.error);

    if (docs.coverLetterText) {
      const comments = page.locator('textarea[name="comments"]');
      if ((await comments.count()) > 0) {
        await comments.first().fill(docs.coverLetterText).catch(() => {});
        coverLetterUploaded = true;
      }
    }

    return { resumeUploaded, coverLetterUploaded, warnings };
  },

  async advanceStep(): Promise<{ advanced: boolean; reachedReview: boolean; validationErrors: string[] }> {
    return { advanced: false, reachedReview: true, validationErrors: [] };
  },

  async detectSubmitOutcome(page: Page): Promise<SubmitOutcomeDetection> {
    await sleep(800);
    const snapshot = await page.evaluate(() => {
      const text = document.body?.innerText || "";
      const lower = text.toLowerCase();
      const url = window.location.href;
      const formGone = document.querySelectorAll('input[name="name"]').length === 0;
      const confirmed =
        /application submitted|thank you for applying|we have received your application/i.test(lower) ||
        /\/thanks\b/i.test(url);
      const blocked = /flagged|spam|error submitting|captcha/i.test(lower);
      return { text: text.slice(0, 300), url, formGone, confirmed, blocked };
    }).catch(() => null);

    if (!snapshot) return { outcome: "not_submitted" };

    if (snapshot.confirmed && snapshot.formGone) {
      return {
        outcome: "confirmed",
        evidence: {
          confirmedAt: new Date().toISOString(),
          confirmationText: snapshot.text.slice(0, 200),
          finalUrl: snapshot.url,
          method: /\/thanks\b/i.test(snapshot.url) ? "url_transition" : "ats_dom_confirmation",
        },
      };
    }

    if (snapshot.blocked) {
      return { outcome: "blocked_or_error", errorMessage: "Lever blocked or errored on submission." };
    }

    return { outcome: "not_submitted" };
  },
};
