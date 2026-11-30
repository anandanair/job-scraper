import fs from "fs";
import path from "path";
import dotenv from "dotenv";

const webEnv = path.resolve(process.cwd(), ".env.local");
const rootEnv = path.resolve(process.cwd(), "..", ".env");
if (fs.existsSync(webEnv)) dotenv.config({ path: webEnv });
if (fs.existsSync(rootEnv)) dotenv.config({ path: rootEnv });

import { Browser, Page } from "playwright-core";
import {
  getAppSettings,
  getApplicationSessionById,
  getCandidateAnswerBank,
  getCoverLetterByJobIdStatic,
  getCustomizedResumeByIdStatic,
  getActiveResumeStyle,
  getJobByIdStatic,
  getUserProfileByEmail,
  markJobAppliedFromSession,
  updateApplicationSession,
} from "../src/lib/supabase/queries";
import { draftApplicationAnswersWithLLM } from "../src/lib/llm";
import { classifyAndPopulateFields } from "../src/lib/auto-apply/classifier";
import { resolveApplicationDestinationOnDemand } from "../src/lib/auto-apply/url-resolver";
import {
  cleanupSessionDocuments,
  materializeApplicationDocuments,
} from "../src/lib/auto-apply/pdf-materializer";
import {
  assertSameTab,
  buildTabBinding,
  connectOrLaunchChromiumCdp,
} from "../src/lib/auto-apply/worker/chrome-cdp";
import { sleep } from "../src/lib/auto-apply/worker/dom-helpers";
import { prepareLinkedInApplySurface } from "../src/lib/auto-apply/worker/adapters/linkedin-easy-apply";
import { resolveAtsAdapterForUrl } from "../src/lib/auto-apply/worker/adapters/registry";
import { ApplicationSession, NormalizedFormField } from "../src/types";

const POLL_INTERVAL_MS = 1000;
const BLOCKER_WAIT_TIMEOUT_MS = 25 * 60 * 1000;
const FINAL_SUBMIT_WATCH_MS = 20 * 60 * 1000;

function parseSessionIdArg(): string {
  const arg = process.argv.find((a) => a.startsWith("--session-id="));
  const val = arg ? arg.split("=")[1]?.trim() : "";
  if (!val) {
    throw new Error("Missing --session-id=<uuid> CLI argument.");
  }
  return val;
}

async function waitForSessionResumeOrApprove(
  sessionId: string,
  expectedStates: string[],
  timeoutMs: number
): Promise<ApplicationSession | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const current = await getApplicationSessionById(sessionId);
    if (!current) return null;
    if (["cancelled", "failed", "submitted"].includes(current.state)) {
      return current;
    }
    if (expectedStates.includes(current.state)) {
      return current;
    }
    await sleep(POLL_INTERVAL_MS);
  }
  return await getApplicationSessionById(sessionId);
}

function mergeFieldsAcrossSteps(
  existing: NormalizedFormField[],
  incoming: NormalizedFormField[],
  stepIndex: number
): NormalizedFormField[] {
  const preserved = existing.filter((f) => f.stepIndex !== stepIndex);
  return [...preserved, ...incoming];
}

async function runWorker() {
  const sessionId = parseSessionIdArg();
  let browser: Browser | null = null;
  let activePage: Page | null = null;

  const handleSignal = async () => {
    cleanupSessionDocuments(sessionId);
    await updateApplicationSession(sessionId, {
      state: "cancelled",
      completed_at: new Date().toISOString(),
    }).catch(() => {});
    if (browser) await browser.close().catch(() => {});
    process.exit(130);
  };

  process.on("SIGINT", handleSignal);
  process.on("SIGTERM", handleSignal);

  try {
    const initialSession = await getApplicationSessionById(sessionId);
    if (!initialSession) {
      throw new Error(`Application session ${sessionId} not found.`);
    }

    await updateApplicationSession(sessionId, {
      worker_pid: process.pid,
      state: "preparing",
    });

    const [job, baseResume, appSettings, answerBank, coverLetter, activeStyle] =
      await Promise.all([
        getJobByIdStatic(initialSession.job_id),
        getUserProfileByEmail(),
        getAppSettings(),
        getCandidateAnswerBank(),
        initialSession.cover_letter_id
          ? getCoverLetterByJobIdStatic(initialSession.job_id)
          : Promise.resolve(null),
        getActiveResumeStyle(),
      ]);

    if (!job) throw new Error(`Job ${initialSession.job_id} not found.`);
    if (!baseResume) throw new Error("Master resume (base_resume) is not configured.");

    const customizedResume = initialSession.customized_resume_id
      ? await getCustomizedResumeByIdStatic(initialSession.customized_resume_id)
      : job.customized_resume_id
        ? await getCustomizedResumeByIdStatic(job.customized_resume_id)
        : null;

    // 1. On-demand ATS URL resolution
    const resolution = await resolveApplicationDestinationOnDemand(job);
    if (!resolution.targetUrl) {
      await updateApplicationSession(sessionId, {
        state: "failed",
        error_message:
          resolution.unsupportedReason ||
          "Auto Apply is disabled because this job does not have an application URL.",
        completed_at: new Date().toISOString(),
      });
      return;
    }
    if (resolution.atsProvider === "unsupported_singpass") {
      await updateApplicationSession(sessionId, {
        ats_provider: "unsupported_singpass",
        target_apply_url: resolution.targetUrl,
        state: "waiting_for_user_input",
        blocker_type: "unsupported_portal",
        blocker_message:
          resolution.unsupportedReason ||
          "MyCareersFuture native applications require Singpass login. Complete manually in browser.",
      });
      return;
    }

    // 2. Materialize temp resume/cover letter PDFs via PDFKit
    const docs = await materializeApplicationDocuments({
      sessionId,
      job,
      baseResume,
      customizedResume,
      coverLetter,
      activeStyle,
    });

    // 3. Connect/launch user's Chromium-based desktop browser (Chrome / Edge / Brave / etc.) via CDP
    const cdp = await connectOrLaunchChromiumCdp();
    browser = cdp.browser;
    activePage = cdp.page;

    let currentUrl = resolution.targetUrl;
    let binding = buildTabBinding({
      browserName: cdp.browserInfo.name,
      browserPath: cdp.browserInfo.executablePath,
      profileDir: cdp.browserInfo.profileDir,
      targetUrl: currentUrl,
      currentPageUrl: currentUrl,
    });

    await updateApplicationSession(sessionId, {
      ats_provider: resolution.atsProvider,
      target_apply_url: currentUrl,
      tab_binding: binding,
      state: "in_progress",
    });

    await activePage.goto(currentUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
    await activePage.bringToFront().catch(() => {});

    // 4. If LinkedIn listing lacked static external URL, check live button for External Apply handoff vs Easy Apply modal
    if (resolution.atsProvider === "linkedin_easy_apply") {
      while (true) {
        const prep = await prepareLinkedInApplySurface(activePage);
        if (prep.mode === "external_handoff" && prep.handoff?.externalPage) {
          activePage = prep.handoff.externalPage;
          currentUrl = prep.handoff.externalUrl || activePage.url();
          const handedOffAdapter = resolveAtsAdapterForUrl(currentUrl);
          binding = buildTabBinding({
            browserName: cdp.browserInfo.name,
            browserPath: cdp.browserInfo.executablePath,
            profileDir: cdp.browserInfo.profileDir,
            targetUrl: currentUrl,
            currentPageUrl: currentUrl,
          });
          await updateApplicationSession(sessionId, {
            ats_provider: handedOffAdapter.id,
            target_apply_url: currentUrl,
            tab_binding: binding,
          });
          break;
        }
        if (prep.mode === "easy_apply") {
          break;
        }
        if (prep.mode === "blocked" && prep.blocker) {
          if (prep.blocker.blockerType === "closed_posting" || prep.blocker.blockerType === "unsupported_portal") {
            await updateApplicationSession(sessionId, {
              state: "failed",
              blocker_type: prep.blocker.blockerType,
              blocker_message: prep.blocker.message || null,
              error_message: prep.blocker.message || "Posting unavailable.",
              completed_at: new Date().toISOString(),
            });
            return;
          }
          await updateApplicationSession(sessionId, {
            state: "waiting_for_user_input",
            blocker_type: prep.blocker.blockerType || "login",
            blocker_message: prep.blocker.message || "Action required in browser.",
          });
          await activePage.bringToFront().catch(() => {});
          const resumed = await waitForSessionResumeOrApprove(
            sessionId,
            ["in_progress"],
            BLOCKER_WAIT_TIMEOUT_MS
          );
          if (!resumed || ["cancelled", "failed", "submitted"].includes(resumed.state)) {
            return;
          }
          continue;
        }
        break;
      }
    }

    let htmlHint = await activePage.content().catch(() => "");
    const adapter = resolveAtsAdapterForUrl(activePage.url(), htmlHint);
    await updateApplicationSession(sessionId, {
      ats_provider: adapter.id,
      target_apply_url: activePage.url(),
    });

    // 5. Stepwise Fill-and-Pause Loop (supports single-page ATSs and multi-step LinkedIn Easy Apply)
    let allFieldDrafts: NormalizedFormField[] = [];
    let docsUploadedOnce = false;
    let reachedFinalReview = false;

    for (let safetyStep = 0; safetyStep < 15; safetyStep += 1) {
      const sameTab = assertSameTab(activePage, binding);
      if (!sameTab.ok) {
        await updateApplicationSession(sessionId, {
          state: "waiting_for_user_input",
          blocker_type: "tab_drift",
          blocker_message: sameTab.reason || "Tab drifted from application form.",
        });
        const resumed = await waitForSessionResumeOrApprove(
          sessionId,
          ["in_progress"],
          BLOCKER_WAIT_TIMEOUT_MS
        );
        if (!resumed || ["cancelled", "failed", "submitted"].includes(resumed.state)) return;
        continue;
      }

      const blocker = await adapter.detectBlockers(activePage);
      if (blocker.blocked) {
        if (blocker.blockerType === "closed_posting") {
          await updateApplicationSession(sessionId, {
            state: "failed",
            blocker_type: "closed_posting",
            blocker_message: blocker.message || null,
            error_message: blocker.message || "Posting closed.",
            completed_at: new Date().toISOString(),
          });
          return;
        }
        await updateApplicationSession(sessionId, {
          state: "waiting_for_user_input",
          blocker_type: blocker.blockerType || "login",
          blocker_message: blocker.message || "Action required in browser.",
        });
        await activePage.bringToFront().catch(() => {});
        const resumed = await waitForSessionResumeOrApprove(
          sessionId,
          ["in_progress"],
          BLOCKER_WAIT_TIMEOUT_MS
        );
        if (!resumed || ["cancelled", "failed", "submitted"].includes(resumed.state)) return;
        continue;
      }

      const stepInfo = await adapter.extractStepInfo(activePage);
      const pageText = await adapter.extractPageText(activePage);
      const rawFields = await adapter.extractVisibleFields(activePage, stepInfo.stepIndex);

      // Classify fields into Tiers 1..5
      const latestAnswerBank = await getCandidateAnswerBank();
      const classified = classifyAndPopulateFields({
        rawFields,
        baseResume,
        applicationProfile: appSettings?.application_profile,
        answerBank: latestAnswerBank,
        jobLocation: job.location,
        pageText,
        stepIndex: stepInfo.stepIndex,
      });

      // Synthesize Tier 3 grounded AI answers (PII stripped + fact-guardrailed)
      if (classified.tier3PendingAi.length > 0) {
        try {
          const aiDrafts = await draftApplicationAnswersWithLLM({
            baseResume,
            customizedResume,
            coverLetter,
            job: {
              company: job.company,
              job_title: job.job_title,
              description: job.description,
              location: job.location,
            },
            questions: classified.tier3PendingAi,
          });
          for (const field of classified.fields) {
            const draft = aiDrafts.find((d) => d.fieldId === field.fieldId);
            if (!draft) continue;
            field.value = draft.answer;
            field.confidence = draft.confidence;
            field.provenanceDetail = draft.sourceCitation;
            field.warnings = draft.warnings;
            if (!draft.answer) {
              field.tier = 4;
              field.provenance = "user_input";
            }
          }
        } catch (llmErr: any) {
          console.warn("[ApplyWorker] LLM drafting error (falling back to user input):", llmErr?.message);
          for (const field of classified.fields) {
            if (field.tier === 3) {
              field.tier = 4;
              field.provenance = "user_input";
              field.warnings.push("AI drafting unavailable — please fill manually.");
            }
          }
        }
      }

      // Deterministically pre-fill Tier 1/2 fields + upload PDFs on current screen before asking user to review
      for (const field of classified.fields) {
        if ((field.tier === 1 || field.tier === 2) && field.value) {
          const res = await adapter.fillField(activePage, field);
          field.verifiedLanded = res.landed;
          if (res.warning) field.warnings.push(res.warning);
        }
      }

      const uploadResult = await adapter.uploadDocuments(activePage, {
        resumePdfPath: docs.resumePdfPath,
        coverLetterPdfPath: docs.coverLetterPdfPath,
        coverLetterText: docs.coverLetterText,
      });
      if (uploadResult.resumeUploaded) docsUploadedOnce = true;

      allFieldDrafts = mergeFieldsAcrossSteps(allFieldDrafts, classified.fields, stepInfo.stepIndex);

      // Pause in JobTrack Review Panel whenever there are fields to review or we're on a single-page/final form
      const needsReview =
        classified.fields.some((f) => f.tier >= 3 || !f.userConfirmed || !f.verifiedLanded) ||
        stepInfo.isFinalReviewStep;

      if (needsReview) {
        await updateApplicationSession(sessionId, {
          state: "ready_for_review",
          current_step_index: stepInfo.stepIndex,
          current_step_label: stepInfo.stepLabel,
          blocker_type: uploadResult.warnings.length > 0 ? "missing_required_input" : null,
          blocker_message:
            uploadResult.warnings.length > 0
              ? uploadResult.warnings.join(" ")
              : null,
          form_schema: allFieldDrafts,
          field_drafts: allFieldDrafts,
        });

        const approvedSession = await waitForSessionResumeOrApprove(
          sessionId,
          ["approved_to_fill"],
          BLOCKER_WAIT_TIMEOUT_MS
        );
        if (!approvedSession || ["cancelled", "failed", "submitted"].includes(approvedSession.state)) {
          return;
        }

        // Inject user-reviewed & confirmed field values into live browser DOM
        const approvedForStep = (approvedSession.field_drafts || []).filter(
          (f) => f.stepIndex === stepInfo.stepIndex
        );
        for (const field of approvedForStep) {
          if (field.value || field.controlType === "checkbox") {
            const res = await adapter.fillField(activePage, field);
            field.verifiedLanded = res.landed;
            if (!res.landed && field.required) {
              field.warnings = [
                ...new Set([...(field.warnings || []), "Could not confirm value landed in browser — verify manually in tab."]),
              ];
            }
          }
        }
        allFieldDrafts = mergeFieldsAcrossSteps(allFieldDrafts, approvedForStep, stepInfo.stepIndex);
        await updateApplicationSession(sessionId, {
          field_drafts: allFieldDrafts,
          state: "in_progress",
        });
      }

      if (stepInfo.isFinalReviewStep) {
        reachedFinalReview = true;
        break;
      }

      // Multi-step advance (e.g., LinkedIn Easy Apply Next -> Review)
      const adv = await adapter.advanceStep(activePage);
      if (adv.validationErrors.length > 0) {
        await updateApplicationSession(sessionId, {
          state: "ready_for_review",
          blocker_type: "missing_required_input",
          blocker_message: `Form validation errors: ${adv.validationErrors.join(" | ")}`,
          field_drafts: allFieldDrafts,
        });
        continue;
      }
      if (!adv.advanced && !adv.reachedReview) {
        reachedFinalReview = true;
        break;
      }
    }

    // 6. Hard-stop before Submit: bring populated browser window to front for human inspection & manual Submit click
    await activePage.bringToFront().catch(() => {});
    const anyLanded = allFieldDrafts.some((f) => f.verifiedLanded);
    await updateApplicationSession(sessionId, {
      state: "awaiting_final_approval",
      blocker_type: null,
      blocker_message: docsUploadedOnce
        ? anyLanded
          ? "Form and documents are populated in your browser. Inspect everything and click Submit directly inside the browser window."
          : "Resume PDF uploaded, but verify all form fields in the browser window before clicking Submit."
        : anyLanded
          ? "Form is populated, but verify your resume PDF is attached in the browser window before clicking Submit."
          : "Could not automatically populate fields on this page. Review the live browser window carefully before clicking Submit.",
      field_drafts: allFieldDrafts,
    });

    // 7. Observe the live browser tab for final submission confirmation (never clicking Submit automatically)
    const watchDeadline = Date.now() + FINAL_SUBMIT_WATCH_MS;
    while (Date.now() < watchDeadline) {
      const latest = await getApplicationSessionById(sessionId);
      if (!latest || ["cancelled", "failed", "submitted"].includes(latest.state)) {
        return;
      }

      if (!activePage || activePage.isClosed()) {
        await updateApplicationSession(sessionId, {
          state: "submission_verification_required",
          blocker_type: null,
          blocker_message:
            "The browser tab was closed before JobTrack observed an ATS confirmation page. Confirm below whether you submitted.",
        });
        return;
      }

      const outcome = await adapter.detectSubmitOutcome(activePage);
      if (outcome.outcome === "confirmed" && outcome.evidence) {
        await updateApplicationSession(sessionId, {
          state: "submitted",
          submission_evidence: outcome.evidence,
          blocker_type: null,
          blocker_message: null,
          completed_at: new Date().toISOString(),
        });
        await markJobAppliedFromSession(
          job.job_id,
          `Applied via JobTrack Auto Apply (${adapter.id})`
        );
        console.log(`[ApplyWorker] Verified submission for ${job.job_id} (${adapter.id}).`);
        return;
      }

      if (outcome.outcome === "verification_pending") {
        await updateApplicationSession(sessionId, {
          state: "submission_verification_required",
          blocker_type: "email_verification_code",
          blocker_message:
            outcome.errorMessage ||
            "Post-submit email verification detected. Enter the verification code in the browser, then confirm below.",
        });
      } else if (outcome.outcome === "blocked_or_error") {
        await updateApplicationSession(sessionId, {
          state: "submission_verification_required",
          blocker_message:
            outcome.errorMessage ||
            "The ATS returned an error or warning banner after submission attempt. Verify in the browser window.",
        });
        return;
      }

      await sleep(1500);
    }

    await updateApplicationSession(sessionId, {
      state: "submission_verification_required",
      blocker_message:
        "Timed out watching for automatic confirmation. Confirm below whether you submitted the application.",
    });
  } catch (err: any) {
    console.error("[ApplyWorker] Fatal error:", err);
    await updateApplicationSession(sessionId, {
      state: "failed",
      error_message: err?.message || "Unexpected Auto Apply worker error.",
      completed_at: new Date().toISOString(),
    }).catch(() => {});
  } finally {
    cleanupSessionDocuments(sessionId);
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}

runWorker().catch((err) => {
  console.error("Unhandled apply-worker error:", err);
  process.exit(1);
});
