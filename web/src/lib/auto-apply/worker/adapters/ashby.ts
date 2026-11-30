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

export const ashbyAdapter: AtsAdapter = {
  id: "ashby",

  matches(url: string): boolean {
    return url.toLowerCase().includes("ashbyhq.com");
  },

  async detectBlockers(page: Page): Promise<StepBlockerDetection> {
    // Switch from job description tab to Application tab if needed
    const applyBtn = page.locator(
      'a[href*="/application"], button:has-text("Apply for this job"), a:has-text("Apply for this job")'
    ).first();
    const hasForm = (await page.locator("#_systemfield_name, .ashby-application-form-field-entry").count()) > 0;
    if (!hasForm && (await applyBtn.count()) > 0) {
      await applyBtn.click().catch(() => {});
      await sleep(1600);
    }

    const state = await page.evaluate(() => {
      const lower = (document.body?.innerText || "").toLowerCase();
      const closed = /this job is no longer available|job posting not found|no longer accepting/i.test(lower);
      const turnstile = Boolean(document.querySelector('[class*="cf-turnstile"], iframe[src*="challenges.cloudflare.com"]'));
      return { closed, turnstile };
    }).catch(() => ({ closed: false, turnstile: false }));

    if (state.closed) {
      return { blocked: true, blockerType: "closed_posting", message: "This Ashby job posting is closed." };
    }
    if (state.turnstile) {
      return {
        blocked: true,
        blockerType: "captcha",
        message: "Complete the Cloudflare Turnstile check in the browser window, then click Resume.",
      };
    }
    return { blocked: false };
  },

  async extractPageText(page: Page): Promise<string> {
    return await page.evaluate(() => document.body?.innerText || "").catch(() => "");
  },

  async extractStepInfo(): Promise<{ stepIndex: number; stepLabel: string; isFinalReviewStep: boolean }> {
    return { stepIndex: 0, stepLabel: "Ashby Application Form", isFinalReviewStep: true };
  },

  async extractVisibleFields(page: Page): Promise<ExtractedRawField[]> {
    await page.locator("#_systemfield_name, .ashby-application-form-field-entry").first().waitFor({ timeout: 8000 }).catch(() => {});
    return await extractStandardFieldsFromPage(page, "form, main");
  },

  async fillField(page: Page, field: NormalizedFormField) {
    // Ashby requires a real Tab keypress so controlled store mutations (`ApiSetFormValue`) commit
    return await fillNormalizedFieldGeneric(page, field, { humanPace: true, tabCommit: true });
  },

  async uploadDocuments(page: Page, docs) {
    const warnings: string[] = [];
    const fileInput = page.locator('input[type="file"]').first();
    const verify = await uploadAndVerifyFile(page, fileInput, docs.resumePdfPath);
    if (!verify.landed && verify.error) warnings.push(verify.error);
    return { resumeUploaded: verify.landed, coverLetterUploaded: false, warnings };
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
      const formGone = document.querySelectorAll("#_systemfield_name").length === 0;
      const spamOrCap = /flagged as possible spam|couldn'?t submit|previously received your application|application limit|already applied/i.test(
        lower
      );
      const confirmed =
        /thank you for applying|application (has been )?submitted|we.?ve received your application/i.test(lower) ||
        /application-submitted|confirmation/i.test(url);
      const missingMatch = text.match(/Missing entry for required field:[^\n]+/g) || [];
      return { text: text.slice(0, 300), url, formGone, spamOrCap, confirmed, missingMatch };
    }).catch(() => null);

    if (!snapshot) return { outcome: "not_submitted" };

    if (snapshot.spamOrCap) {
      return {
        outcome: "blocked_or_error",
        errorMessage: "Ashby reported a spam block, application cap, or duplicate application banner.",
      };
    }

    if (snapshot.formGone && snapshot.confirmed) {
      return {
        outcome: "confirmed",
        evidence: {
          confirmedAt: new Date().toISOString(),
          confirmationText: snapshot.text.slice(0, 200),
          finalUrl: snapshot.url,
          method: /application-submitted/i.test(snapshot.url) ? "url_transition" : "ats_dom_confirmation",
        },
      };
    }

    if (snapshot.missingMatch.length > 0 && !snapshot.formGone) {
      return {
        outcome: "not_submitted",
        missingFields: snapshot.missingMatch,
      };
    }

    return { outcome: "not_submitted" };
  },
};
