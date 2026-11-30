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

const MODAL_SEL = ".jobs-easy-apply-modal, [data-test-modal-id='easy-apply-modal'], div[role='dialog']";

export interface LinkedInHandoffResult {
  externalPage?: Page;
  externalUrl?: string;
}

function unwrapExternalApplyHref(rawHref: string, baseUrl: string): string | null {
  if (!rawHref) return null;
  const cleaned = rawHref.replace(/&amp;/g, "&").trim();
  try {
    const parsed = new URL(cleaned, baseUrl);
    const nested =
      parsed.searchParams.get("url") ||
      parsed.searchParams.get("redirectUrl") ||
      parsed.searchParams.get("sessionRedirect");
    if (nested && /^https?:\/\//i.test(nested)) {
      return nested;
    }
    if (
      /^https?:\/\//i.test(parsed.toString()) &&
      !parsed.hostname.toLowerCase().includes("linkedin.com")
    ) {
      return parsed.toString();
    }
  } catch {}
  return null;
}

/**
 * Inspects a LinkedIn job posting page in the real Chromium session:
 * - Supports both classic `.jobs-apply-button` DOM and newer SDUI (`isSdui=true`) oblique classes.
 * - If Easy Apply button exists, opens the modal.
 * - If External Apply button/link exists (including `/safety/go/?url=...`), clicks/unwraps it and returns the external tab/URL for ATS handoff.
 */
export async function prepareLinkedInApplySurface(page: Page): Promise<{
  mode: "easy_apply" | "external_handoff" | "blocked";
  blocker?: StepBlockerDetection;
  handoff?: LinkedInHandoffResult;
}> {
  await sleep(1400);

  const pageUrl = page.url().toLowerCase();
  if (
    pageUrl.includes("/login") ||
    pageUrl.includes("/authwall") ||
    pageUrl.includes("/uas/login")
  ) {
    return {
      mode: "blocked",
      blocker: {
        blocked: true,
        blockerType: "login",
        message: "Sign in to LinkedIn inside the opened browser window, then click Resume.",
      },
    };
  }
  if (pageUrl.includes("/checkpoint")) {
    return {
      mode: "blocked",
      blocker: {
        blocked: true,
        blockerType: "mfa",
        message: "Complete the LinkedIn verification checkpoint in the browser window, then click Resume.",
      },
    };
  }

  // Wait briefly for classic OR SDUI job action buttons/links to render
  await page
    .locator(
      [
        "button.jobs-apply-button",
        ".jobs-s-apply button",
        "a.jobs-apply-button",
        "[data-view-name='job-apply-button']",
        "[data-live-test-job-apply-button]",
        "a[aria-label*='Apply' i]",
        "button[aria-label*='Apply' i]",
        "a[href*='/safety/go/']",
      ].join(", ")
    )
    .first()
    .waitFor({ state: "visible", timeout: 8000 })
    .catch(() => {});

  const buttonInfo = await page.evaluate(() => {
    for (const prev of Array.from(document.querySelectorAll("[data-jobtrack-apply-target]"))) {
      prev.removeAttribute("data-jobtrack-apply-target");
    }

    const text = (document.body?.innerText || "").toLowerCase();
    const hasEasyModal = Boolean(
      document.querySelector(".jobs-easy-apply-modal, [data-test-modal-id='easy-apply-modal']")
    );

    const candidates = Array.from(
      document.querySelectorAll("button, a[href], a[role='button'], [role='button']")
    ) as HTMLElement[];

    let bestEl: HTMLElement | null = null;
    let bestScore = 0;
    let bestText = "";
    let bestHref = "";

    for (const el of candidates) {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
        continue;
      }
      if (el.closest("[aria-hidden='true']")) continue;
      if (el.getAttribute("aria-disabled") === "true" || (el as HTMLButtonElement).disabled) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const ariaLabel = (el.getAttribute("aria-label") || "").trim();
      const rawText = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      const combined = (ariaLabel || rawText).trim();
      const lowerCombined = `${ariaLabel} ${rawText}`.toLowerCase();
      const href = el.tagName.toLowerCase() === "a" ? el.getAttribute("href") || "" : "";

      if (/\b(filter|clicked apply|sign in|log in)\b/i.test(lowerCombined)) {
        continue;
      }

      let score = 0;
      if (
        el.matches(
          "button.jobs-apply-button, .jobs-s-apply button, a.jobs-apply-button, [data-view-name='job-apply-button'], [data-live-test-job-apply-button]"
        )
      ) {
        score += 100;
      }

      if (/easy\s*apply/i.test(ariaLabel) || /^easy\s*apply$/i.test(rawText)) {
        score += 90;
      } else if (
        /apply\s+on\s+company\s+website|apply\s+for\s+this\s+job|^apply$/i.test(ariaLabel) ||
        /^apply\b/i.test(ariaLabel)
      ) {
        score += 85;
      }

      if (href.includes("/safety/go/") && /^apply\b/i.test(rawText)) {
        score += 75;
      }

      if (/^(easy\s*apply|apply|apply now|apply on company website)$/i.test(rawText)) {
        score += 50;
      }

      if (score === 0) continue;

      if (el.closest("main")) score += 10;
      if (rect.top >= 0 && rect.top <= 900) score += 10;

      if (score > bestScore) {
        bestScore = score;
        bestEl = el;
        bestText = combined || rawText;
        bestHref = href;
      }
    }

    if (bestEl) {
      bestEl.setAttribute("data-jobtrack-apply-target", "1");
    }

    const loginLink = document.querySelector(
      'a[href*="/login"], a[href*="/uas/login"], form[action*="login"]'
    );
    const signInControl = Array.from(document.querySelectorAll("button, a")).find((el) => {
      const t = (el.textContent || "").replace(/\s+/g, " ").trim();
      return /^(sign in|join now)$/i.test(t);
    });
    const hasSignInPrompt = Boolean((loginLink || signInControl) && !bestEl);

    const isAlreadyApplied =
      (/\bapplied\b/i.test(text.slice(0, 1200)) &&
        Boolean(document.querySelector(".jobs-s-apply--fadein, .artdeco-inline-feedback--success"))) ||
      (!bestEl && /\byou applied\b|\bapplied on\b|\bapplication submitted\b/i.test(text.slice(0, 1600)));

    const isClosed = /no longer accepting applications/i.test(text);

    return {
      hasEasyModal,
      btnText: bestText,
      btnHref: bestHref,
      hasBtn: Boolean(bestEl),
      isAlreadyApplied,
      isClosed,
      hasSignInPrompt,
    };
  }).catch(() => ({
    hasEasyModal: false,
    btnText: "",
    btnHref: "",
    hasBtn: false,
    isAlreadyApplied: false,
    isClosed: false,
    hasSignInPrompt: false,
  }));

  if (buttonInfo.hasSignInPrompt) {
    return {
      mode: "blocked",
      blocker: {
        blocked: true,
        blockerType: "login",
        message: "LinkedIn requires sign-in to apply. Sign in inside the browser window, then click Resume.",
      },
    };
  }

  if (buttonInfo.isClosed) {
    return {
      mode: "blocked",
      blocker: {
        blocked: true,
        blockerType: "closed_posting",
        message: "LinkedIn reports this role is no longer accepting applications.",
      },
    };
  }

  if (buttonInfo.isAlreadyApplied) {
    return {
      mode: "blocked",
      blocker: {
        blocked: true,
        blockerType: "closed_posting",
        message: "LinkedIn shows you have already applied to this posting.",
      },
    };
  }

  if (buttonInfo.hasEasyModal) {
    return { mode: "easy_apply" };
  }

  if (!buttonInfo.hasBtn) {
    return {
      mode: "blocked",
      blocker: {
        blocked: true,
        blockerType: "unsupported_portal",
        message: "Could not locate an Apply or Easy Apply button on this LinkedIn page. Review manually in the browser.",
      },
    };
  }

  const targetLocator = page.locator('[data-jobtrack-apply-target="1"]').first();

  // Easy Apply modal trigger
  if (/easy\s*apply/i.test(buttonInfo.btnText)) {
    await targetLocator.click({ timeout: 5000 }).catch(() => {});
    await page.locator(MODAL_SEL).first().waitFor({ timeout: 8000 }).catch(() => {});
    return { mode: "easy_apply" };
  }

  // External Apply button / link — unwrap /safety/go/?url=... if present and capture popup or redirect
  const directExternalUrl = unwrapExternalApplyHref(buttonInfo.btnHref, page.url());
  const context = page.context();
  const existingPages = new Set(context.pages());
  const popupPromise = context.waitForEvent("page", { timeout: 6000 }).catch(() => null);

  await targetLocator.click({ timeout: 5000 }).catch(() => {});

  const popup =
    (await popupPromise) ||
    context.pages().find((p) => !existingPages.has(p)) ||
    null;

  if (popup) {
    await popup.waitForLoadState("domcontentloaded", { timeout: 15000 }).catch(() => {});

    // Wait for /safety/go/ or shortlinks (e.g. grnh.se) to finish redirecting off LinkedIn
    const settleDeadline = Date.now() + 7000;
    let triedDirectUnwrap = false;
    while (Date.now() < settleDeadline) {
      const popUrl = popup.url().toLowerCase();
      if (
        popUrl &&
        popUrl !== "about:blank" &&
        !popUrl.includes("/safety/go") &&
        !popUrl.includes("/redir/") &&
        !popUrl.includes("//grnh.se/")
      ) {
        break;
      }
      if (
        !triedDirectUnwrap &&
        directExternalUrl &&
        (popUrl.includes("/safety/go") || popUrl.includes("/redir/")) &&
        settleDeadline - Date.now() < 5500
      ) {
        triedDirectUnwrap = true;
        await popup.goto(directExternalUrl, { waitUntil: "domcontentloaded", timeout: 25000 }).catch(() => {});
      }
      await sleep(300);
    }

    await popup.waitForLoadState("domcontentloaded", { timeout: 10000 }).catch(() => {});
    const finalPopupUrl = popup.url();
    const lowerFinal = finalPopupUrl.toLowerCase();
    if (finalPopupUrl && !lowerFinal.includes("linkedin.com") && !lowerFinal.includes("/safety/go")) {
      return {
        mode: "external_handoff",
        handoff: { externalPage: popup, externalUrl: finalPopupUrl },
      };
    }
  }

  await sleep(2200);
  if (!page.url().toLowerCase().includes("linkedin.com")) {
    return {
      mode: "external_handoff",
      handoff: { externalPage: page, externalUrl: page.url() },
    };
  }

  // Direct external navigation fallback when LinkedIn anchor pointed to /safety/go/?url=...
  if (directExternalUrl) {
    await page.goto(directExternalUrl, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {});
    await sleep(1200);
    if (!page.url().toLowerCase().includes("linkedin.com")) {
      return {
        mode: "external_handoff",
        handoff: { externalPage: page, externalUrl: page.url() },
      };
    }
  }

  return {
    mode: "blocked",
    blocker: {
      blocked: true,
      blockerType: "unsupported_portal",
      message: "Clicked Apply on LinkedIn but could not detect an Easy Apply modal or external ATS tab.",
    },
  };
}

export const linkedinEasyApplyAdapter: AtsAdapter = {
  id: "linkedin_easy_apply",

  matches(url: string): boolean {
    return url.toLowerCase().includes("linkedin.com");
  },

  async detectBlockers(page: Page): Promise<StepBlockerDetection> {
    const u = page.url().toLowerCase();
    if (u.includes("/login") || u.includes("/authwall") || u.includes("/checkpoint")) {
      return {
        blocked: true,
        blockerType: u.includes("/checkpoint") ? "mfa" : "login",
        message: "Complete LinkedIn login/verification in the browser window, then click Resume.",
      };
    }
    const hasOpenModal = await page.evaluate(() => {
      const m = document.querySelector(".jobs-easy-apply-modal, [data-test-modal-id='easy-apply-modal']");
      if (m) return true;
      return Array.from(document.querySelectorAll("div[role='dialog']")).some((d) => {
        const st = window.getComputedStyle(d);
        return (
          st.display !== "none" &&
          st.visibility !== "hidden" &&
          d.querySelectorAll("input, select, textarea, progress").length > 0
        );
      });
    }).catch(() => false);
    if (!hasOpenModal) {
      const prep = await prepareLinkedInApplySurface(page);
      if (prep.mode === "blocked" && prep.blocker) return prep.blocker;
    }
    return { blocked: false };
  },

  async extractPageText(page: Page): Promise<string> {
    return await page
      .locator(MODAL_SEL)
      .first()
      .innerText()
      .catch(async () => await page.evaluate(() => document.body?.innerText || "").catch(() => ""));
  },

  async extractStepInfo(page: Page): Promise<{ stepIndex: number; stepLabel: string; isFinalReviewStep: boolean }> {
    const info = await page.evaluate((modalSel) => {
      const modal = document.querySelector(modalSel) || document;
      const heading =
        modal.querySelector("h3, h2, .jobs-easy-apply-form-section__grouping-title")?.textContent?.trim() ||
        "Easy Apply Step";
      const submitBtn = Array.from(modal.querySelectorAll("button")).find((b) => {
        const htmlEl = b as HTMLElement;
        const style = window.getComputedStyle(htmlEl);
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          (htmlEl.offsetParent === null && style.position !== "fixed")
        ) {
          return false;
        }
        return /submit application/i.test((b.textContent || "") + " " + (b.getAttribute("aria-label") || ""));
      });
      const progress = modal.querySelector("progress, [role='progressbar']");
      const valNow = Number(progress?.getAttribute("aria-valuenow") || "0");
      return { heading, hasSubmit: Boolean(submitBtn), valNow };
    }, MODAL_SEL).catch(() => ({ heading: "Easy Apply Step", hasSubmit: false, valNow: 0 }));

    return {
      stepIndex: info.valNow || 0,
      stepLabel: info.hasSubmit ? "Review Application (Final Step — Ready for You to Submit)" : info.heading,
      isFinalReviewStep: info.hasSubmit,
    };
  },

  async extractVisibleFields(page: Page): Promise<ExtractedRawField[]> {
    const fields = await extractStandardFieldsFromPage(page, MODAL_SEL);
    // Exclude "Follow company" checkbox from user review unless needed; handled explicitly in uploadDocuments/step cleanup
    return fields.filter((f) => !/follow\s+.*to\s+stay\s+up\s+to\s+date/i.test(f.label) && f.fieldId !== "follow-company-checkbox");
  },

  async fillField(page: Page, field: NormalizedFormField) {
    // Always enforce human-paced typing on LinkedIn Easy Apply
    return await fillNormalizedFieldGeneric(page, field, { humanPace: true });
  },

  async uploadDocuments(page: Page, docs) {
    const warnings: string[] = [];
    let resumeUploaded = false;

    const modal = page.locator(MODAL_SEL).first();
    // Uncheck "Follow company" checkbox by default for clean user UX
    const followCb = modal.locator('#follow-company-checkbox, input[type="checkbox"][id*="follow" i]');
    if ((await followCb.count()) > 0) {
      await followCb.first().setChecked(false, { force: true }).catch(() => {});
    }

    const fileInput = modal.locator('input[type="file"]');
    if ((await fileInput.count()) > 0) {
      const verify = await uploadAndVerifyFile(page, fileInput.first(), docs.resumePdfPath);
      resumeUploaded = verify.landed;
      if (!verify.landed && verify.error) warnings.push(verify.error);
    } else {
      // LinkedIn often pre-selects an existing uploaded resume card if no upload input is shown on this step
      resumeUploaded = true;
    }

    return { resumeUploaded, coverLetterUploaded: false, warnings };
  },

  async advanceStep(page: Page): Promise<{ advanced: boolean; reachedReview: boolean; validationErrors: string[] }> {
    const modal = page.locator(MODAL_SEL).first();

    // NEVER click Submit application automatically!
    const submitBtn = modal
      .locator('button[aria-label*="Submit application" i], button:has-text("Submit application")')
      .filter({ visible: true });
    if ((await submitBtn.count()) > 0) {
      return { advanced: false, reachedReview: true, validationErrors: [] };
    }

    const nextOrReview = modal
      .locator(
        'button[aria-label*="Review your application" i], button[aria-label*="Continue to next step" i], button:has-text("Review"), button:has-text("Next")'
      )
      .filter({ visible: true })
      .first();

    if ((await nextOrReview.count()) === 0) {
      return { advanced: false, reachedReview: true, validationErrors: [] };
    }

    await sleep(600);
    await nextOrReview.click({ timeout: 5000 }).catch(() => {});
    await sleep(1100);

    const validationErrors = await modal.evaluate((el) => {
      return Array.from(
        el.querySelectorAll(".artdeco-inline-feedback--error, .fb-dash-form-element__error-field")
      )
        .map((n) => (n.textContent || "").trim())
        .filter(Boolean);
    }).catch(() => [] as string[]);

    if (validationErrors.length > 0) {
      return { advanced: false, reachedReview: false, validationErrors };
    }

    const nowHasSubmit = (await submitBtn.count()) > 0;
    return {
      advanced: true,
      reachedReview: nowHasSubmit,
      validationErrors: [],
    };
  },

  async detectSubmitOutcome(page: Page): Promise<SubmitOutcomeDetection> {
    await sleep(700);
    const snapshot = await page.evaluate(() => {
      const text = document.body?.innerText || "";
      const lower = text.toLowerCase();
      const confirmed =
        /application sent|your application was sent to/i.test(lower) ||
        Boolean(document.querySelector(".jp-post-apply-modal, [data-test-modal-id='post-apply-modal']"));
      return { confirmed, text: text.slice(0, 300), url: window.location.href };
    }).catch(() => null);

    if (snapshot?.confirmed) {
      return {
        outcome: "confirmed",
        evidence: {
          confirmedAt: new Date().toISOString(),
          confirmationText: snapshot.text.slice(0, 200),
          finalUrl: snapshot.url,
          method: "ats_dom_confirmation",
        },
      };
    }
    return { outcome: "not_submitted" };
  },
};
