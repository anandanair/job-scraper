import {
  ApplicationBlockerType,
  AtsProviderId,
  FormControlType,
  NormalizedFormField,
  SubmissionEvidence,
} from "@/types";

export interface ExtractedRawField {
  fieldId: string;
  label: string;
  controlType: FormControlType;
  required: boolean;
  options?: string[];
  maxLength?: number | null;
  currentValue?: string;
  placeholder?: string;
  selectorHint?: string;
  isHiddenOrTrap?: boolean;
}

export interface StepBlockerDetection {
  blocked: boolean;
  blockerType?: ApplicationBlockerType;
  message?: string;
}

export interface FileUploadVerification {
  landed: boolean;
  reportedFileName?: string | null;
  error?: string;
}

export interface SubmitOutcomeDetection {
  outcome: "confirmed" | "blocked_or_error" | "verification_pending" | "not_submitted";
  evidence?: SubmissionEvidence;
  errorMessage?: string;
  missingFields?: string[];
}

export interface UrlResolutionResult {
  atsProvider: AtsProviderId;
  targetUrl: string;
  canonicalUrl: string;
  resolvedExternally: boolean;
  needsBrowserInspect: boolean;
  unsupportedReason?: string;
}

/**
 * Thin ATS adapter contract implemented by Greenhouse, Lever, Ashby, LinkedIn Easy Apply, and Generic drivers.
 * Browser Playwright Page is typed loosely (`any`) in shared types so non-worker Next.js routes never bundle playwright-core.
 */
export interface AtsAdapter {
  readonly id: AtsProviderId;
  matches(url: string, pageHtmlOrTitle?: string): boolean;
  detectBlockers(page: any): Promise<StepBlockerDetection>;
  extractPageText(page: any): Promise<string>;
  extractStepInfo(page: any): Promise<{ stepIndex: number; stepLabel: string; isFinalReviewStep: boolean }>;
  extractVisibleFields(page: any, stepIndex: number): Promise<ExtractedRawField[]>;
  fillField(page: any, field: NormalizedFormField): Promise<{ landed: boolean; observedValue?: string; warning?: string }>;
  uploadDocuments(
    page: any,
    docs: { resumePdfPath: string; coverLetterPdfPath?: string | null; coverLetterText?: string | null }
  ): Promise<{ resumeUploaded: boolean; coverLetterUploaded: boolean; warnings: string[] }>;
  advanceStep(page: any): Promise<{ advanced: boolean; reachedReview: boolean; validationErrors: string[] }>;
  detectSubmitOutcome(page: any): Promise<SubmitOutcomeDetection>;
}
