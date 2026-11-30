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

export const genericAdapter: AtsAdapter = {
  id: "generic",

  matches(): boolean {
    return true;
  },

  async detectBlockers(page: Page): Promise<StepBlockerDetection> {
    const state = await page.evaluate(() => {
      const lower = (document.body?.innerText || "").toLowerCase();
      const hasCaptcha = Boolean(
        document.querySelector('iframe[src*="recaptcha"][title*="challenge" i], iframe[src*="hcaptcha"], [class*="cf-turnstile"]')
      );
      const hasLogin =
        Boolean(document.querySelector('input[type="password"]')) &&
        /sign in|log in|create account/i.test(lower);
      const closed = /no longer accepting|position has been filled|job not found|expired/i.test(lower);
      return { hasCaptcha, hasLogin, closed };
    }).catch(() => ({ hasCaptcha: false, hasLogin: false, closed: false }));

    if (state.closed) {
      return { blocked: true, blockerType: "closed_posting", message: "This job posting appears closed or expired." };
    }
    if (state.hasLogin) {
      return {
        blocked: true,
        blockerType: "login",
        message: "Sign in or create an account in the browser window, then click Resume.",
      };
    }
    if (state.hasCaptcha) {
      return {
        blocked: true,
        blockerType: "captcha",
        message: "Complete the CAPTCHA challenge in the browser window, then click Resume.",
      };
    }
    return { blocked: false };
  },

  async extractPageText(page: Page): Promise<string> {
    return await page.evaluate(() => document.body?.innerText || "").catch(() => "");
  },

  async extractStepInfo(): Promise<{ stepIndex: number; stepLabel: string; isFinalReviewStep: boolean }> {
    return { stepIndex: 0, stepLabel: "Application Form", isFinalReviewStep: true };
  },

  async extractVisibleFields(page: Page): Promise<ExtractedRawField[]> {
    return await extractStandardFieldsFromPage(page);
  },

  async fillField(page: Page, field: NormalizedFormField) {
    return await fillNormalizedFieldGeneric(page, field);
  },

  async uploadDocuments(page: Page, docs) {
    const warnings: string[] = [];
    let resumeUploaded = false;
    const fileInput = page.locator('input[type="file"]');
    if ((await fileInput.count()) > 0) {
      const verify = await uploadAndVerifyFile(page, fileInput.first(), docs.resumePdfPath);
      resumeUploaded = verify.landed;
      if (!verify.landed && verify.error) warnings.push(verify.error);
    }
    return { resumeUploaded, coverLetterUploaded: false, warnings };
  },

  async advanceStep(): Promise<{ advanced: boolean; reachedReview: boolean; validationErrors: string[] }> {
    return { advanced: false, reachedReview: true, validationErrors: [] };
  },

  async detectSubmitOutcome(page: Page): Promise<SubmitOutcomeDetection> {
    await sleep(700);
    const snapshot = await page.evaluate(() => {
      const text = document.body?.innerText || "";
      const lower = text.toLowerCase();
      const url = window.location.href;
      const confirmed =
        /thank you for applying|application (has been )?(submitted|received)|we.?ve received your application|successfully submitted/i.test(
          lower
        ) || /\/(confirmation|thanks?|application-submitted)\b/i.test(url);
      return { confirmed, text: text.slice(0, 300), url };
    }).catch(() => null);

    if (snapshot?.confirmed) {
      return {
        outcome: "confirmed",
        evidence: {
          confirmedAt: new Date().toISOString(),
          confirmationText: snapshot.text.slice(0, 200),
          finalUrl: snapshot.url,
          method: /\/(confirmation|thanks?|application-submitted)\b/i.test(snapshot.url)
            ? "url_transition"
            : "ats_dom_confirmation",
        },
      };
    }

    return { outcome: "not_submitted" };
  },
};
