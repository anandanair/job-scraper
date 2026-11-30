import { Page } from "playwright-core";
import { NormalizedFormField } from "@/types";
import {
  AtsAdapter,
  ExtractedRawField,
  StepBlockerDetection,
  SubmitOutcomeDetection,
} from "../../types";
import {
  DomSurface,
  extractStandardFieldsFromPage,
  fillNormalizedFieldGeneric,
  resolveEmbeddedFormSurface,
  sleep,
  uploadAndVerifyFile,
} from "../dom-helpers";

const GREENHOUSE_FRAME_NEEDLES = ["greenhouse.io"];
const GREENHOUSE_FORM_SELECTORS = [
  "form#application_form",
  "form#application-form",
  "input#first_name",
  "input[id='first_name']",
  "input[type='file']#resume",
];

async function getGreenhouseSurface(page: Page, waitMs = 8000): Promise<DomSurface> {
  return await resolveEmbeddedFormSurface(
    page,
    GREENHOUSE_FRAME_NEEDLES,
    GREENHOUSE_FORM_SELECTORS,
    waitMs
  );
}

export const greenhouseAdapter: AtsAdapter = {
  id: "greenhouse",

  matches(url: string, pageHtmlOrTitle = ""): boolean {
    const u = url.toLowerCase();
    return (
      u.includes("greenhouse.io") ||
      u.includes("grnh.se") ||
      u.includes("gh_jid=") ||
      /powered by greenhouse/i.test(pageHtmlOrTitle)
    );
  },

  async detectBlockers(page: Page): Promise<StepBlockerDetection> {
    const surface = await getGreenhouseSurface(page, 6000);
    const info = await surface
      .evaluate(() => {
        const text = (document.body?.innerText || "").toLowerCase();
        const hasOtpInput = Boolean(
          document.querySelector('input[name*="security_code" i], input[id*="security_code" i]')
        );
        const hasEmailVerifyText =
          /verification code.*email|security code.*email|enter the code sent to/i.test(text);
        const hasVisibleCaptcha = Boolean(
          document.querySelector('iframe[src*="recaptcha"][title*="challenge" i], iframe[src*="hcaptcha"]')
        );
        const isClosed =
          /the job you are looking for is no longer open|no longer accepting applications|job not found/i.test(text);
        return { hasOtpInput, hasEmailVerifyText, hasVisibleCaptcha, isClosed };
      })
      .catch(() => ({
        hasOtpInput: false,
        hasEmailVerifyText: false,
        hasVisibleCaptcha: false,
        isClosed: false,
      }));

    if (info.isClosed) {
      return {
        blocked: true,
        blockerType: "closed_posting",
        message: "This Greenhouse job posting appears to be closed.",
      };
    }
    if (info.hasOtpInput || info.hasEmailVerifyText) {
      return {
        blocked: true,
        blockerType: "email_verification_code",
        message: "Greenhouse requested an email verification code. Enter the code in the browser window, then resume or confirm.",
      };
    }
    if (info.hasVisibleCaptcha) {
      return {
        blocked: true,
        blockerType: "captcha",
        message: "Complete the CAPTCHA challenge in the browser window, then click Resume.",
      };
    }
    return { blocked: false };
  },

  async extractPageText(page: Page): Promise<string> {
    const surface = await getGreenhouseSurface(page, 500);
    const outerText = await page.evaluate(() => document.body?.innerText || "").catch(() => "");
    if (surface === page) return outerText;
    const innerText = await surface.evaluate(() => document.body?.innerText || "").catch(() => "");
    return `${outerText}\n${innerText}`.trim();
  },

  async extractStepInfo(): Promise<{ stepIndex: number; stepLabel: string; isFinalReviewStep: boolean }> {
    return { stepIndex: 0, stepLabel: "Greenhouse Application Form", isFinalReviewStep: true };
  },

  async extractVisibleFields(page: Page): Promise<ExtractedRawField[]> {
    // Resolves either direct page forms OR embedded `#grnhse_iframe` (`boards.greenhouse.io` / `job-boards.greenhouse.io`)
    const surface = await getGreenhouseSurface(page, 6000);
    await surface
      .locator(GREENHOUSE_FORM_SELECTORS.join(", "))
      .first()
      .waitFor({ timeout: 5000 })
      .catch(() => {});

    const hasExplicitForm =
      (await surface.locator("form#application_form, form#application-form").count().catch(() => 0)) > 0;
    return await extractStandardFieldsFromPage(
      surface,
      hasExplicitForm ? "form#application_form, form#application-form" : undefined
    );
  },

  async fillField(page: Page, field: NormalizedFormField) {
    const surface = await getGreenhouseSurface(page, 800);
    return await fillNormalizedFieldGeneric(surface, field);
  },

  async uploadDocuments(page: Page, docs) {
    const surface = await getGreenhouseSurface(page, 800);
    const warnings: string[] = [];
    let resumeUploaded = false;
    let coverLetterUploaded = false;

    const resumeLocator = surface
      .locator(
        'input[type="file"][id*="resume" i], input[type="file"][name*="resume" i], input[type="file"]'
      )
      .first();

    const resVerify = await uploadAndVerifyFile(surface, resumeLocator, docs.resumePdfPath);
    resumeUploaded = resVerify.landed;
    if (!resVerify.landed && resVerify.error) {
      warnings.push(resVerify.error);
    }

    if (docs.coverLetterPdfPath) {
      const clFileLocator = surface.locator(
        'input[type="file"][id*="cover" i], input[type="file"][name*="cover" i]'
      );
      if ((await clFileLocator.count()) > 0) {
        const clVerify = await uploadAndVerifyFile(surface, clFileLocator.first(), docs.coverLetterPdfPath);
        coverLetterUploaded = clVerify.landed;
        if (!clVerify.landed && clVerify.error) warnings.push(clVerify.error);
      } else if (docs.coverLetterText) {
        const clTextarea = surface.locator('textarea[id*="cover" i], textarea[name*="cover" i]');
        if ((await clTextarea.count()) > 0) {
          await clTextarea.first().fill(docs.coverLetterText).catch(() => {});
          coverLetterUploaded = true;
        }
      }
    }

    return { resumeUploaded, coverLetterUploaded, warnings };
  },

  async advanceStep(): Promise<{ advanced: boolean; reachedReview: boolean; validationErrors: string[] }> {
    return { advanced: false, reachedReview: true, validationErrors: [] };
  },

  async detectSubmitOutcome(page: Page): Promise<SubmitOutcomeDetection> {
    await sleep(800);
    const surface = await getGreenhouseSurface(page, 300);
    const targets: DomSurface[] = surface === page ? [page] : [surface, page];

    for (const target of targets) {
      const snapshot = await target
        .evaluate(() => {
          const text = document.body?.innerText || "";
          const lower = text.toLowerCase();
          const url = window.location.href;
          const hasOtp =
            Boolean(document.querySelector('input[name*="security_code" i], input[id*="security_code" i]')) ||
            /verification code.*email|security code.*email/i.test(lower);
          const hasConfirmation =
            /thank you for applying|application has been received|your application has been submitted|we have received your application/i.test(
              lower
            ) || /confirmation|thank_you/i.test(url);
          const formGone = document.querySelectorAll("form#application_form, form#application-form").length === 0;
          const errors = Array.from(
            document.querySelectorAll(".field-error, .error-message, [role='alert']")
          )
            .map((e) => (e.textContent || "").trim())
            .filter(Boolean);
          const isSpam = /flagged as possible spam|already applied|couldn't submit/i.test(lower);
          return { text: text.slice(0, 400), url, hasOtp, hasConfirmation, formGone, errors, isSpam };
        })
        .catch(() => null);

      if (!snapshot) continue;

      if (snapshot.isSpam) {
        return {
          outcome: "blocked_or_error",
          errorMessage: "Greenhouse flagged or rejected the submission.",
        };
      }

      if (snapshot.hasOtp) {
        return {
          outcome: "verification_pending",
          errorMessage: "Greenhouse requires email verification code to complete submission.",
        };
      }

      if (snapshot.hasConfirmation && (snapshot.formGone || /thank|confirm/i.test(snapshot.url))) {
        return {
          outcome: "confirmed",
          evidence: {
            confirmedAt: new Date().toISOString(),
            confirmationText: snapshot.text.slice(0, 200),
            finalUrl: snapshot.url,
            method: /confirmation|thank_you/i.test(snapshot.url) ? "url_transition" : "ats_dom_confirmation",
          },
        };
      }

      if (snapshot.errors.length > 0 && !snapshot.formGone) {
        return {
          outcome: "not_submitted",
          missingFields: snapshot.errors,
        };
      }
    }

    return { outcome: "not_submitted" };
  },
};
