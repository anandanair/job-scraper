"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Chrome,
  ExternalLink,
  FileCheck2,
  FileText,
  Loader2,
  Mail,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Wand2,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { resolveJobListingUrl } from "@/lib/jobs/url";
import {
  ApplicationSession,
  ApplicationSessionState,
  CoverLetter,
  Job,
  NormalizedFormField,
  Resume,
} from "@/types";

interface AutoApplyWorkspaceClientProps {
  initialJob: Job;
  baseResume: Resume | null;
  initialCoverLetter: CoverLetter | null;
  initialSession: ApplicationSession | null;
  initialDuplicateCheck: {
    isDuplicate: boolean;
    reason?: string;
    existingSessionId?: string;
  };
  linkedInTodayCount: number;
  dailyWarnLimit: number;
  isServerless: boolean;
}

const STATE_BADGE: Record<
  ApplicationSessionState,
  { label: string; classes: string }
> = {
  not_started: { label: "Not Started", classes: "bg-zinc-100 text-zinc-700 border-zinc-200" },
  preparing: { label: "Preparing Browser...", classes: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  in_progress: { label: "Inspecting & Filling Form...", classes: "bg-blue-50 text-blue-700 border-blue-200" },
  waiting_for_user_input: { label: "Action Needed in Browser", classes: "bg-amber-50 text-amber-900 border-amber-300" },
  ready_for_review: { label: "Ready for Your Review", classes: "bg-violet-50 text-violet-900 border-violet-300" },
  approved_to_fill: { label: "Injecting Approved Answers...", classes: "bg-sky-50 text-sky-800 border-sky-200" },
  awaiting_final_approval: { label: "Ready in Browser — Click Submit", classes: "bg-emerald-50 text-emerald-900 border-emerald-300" },
  submitted: { label: "Submitted & Verified", classes: "bg-emerald-100 text-emerald-950 border-emerald-300" },
  submission_verification_required: { label: "Verification Required", classes: "bg-amber-100 text-amber-950 border-amber-300" },
  failed: { label: "Failed / Stopped", classes: "bg-rose-50 text-rose-800 border-rose-200" },
  cancelled: { label: "Cancelled", classes: "bg-zinc-100 text-zinc-600 border-zinc-200" },
};

const PROVENANCE_CHIP: Record<
  NormalizedFormField["provenance"],
  { label: string; classes: string }
> = {
  base_resume: { label: "Master Resume", classes: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  answer_bank: { label: "Answer Bank", classes: "bg-sky-50 text-sky-800 border-sky-200" },
  user_rule: { label: "Profile Rule", classes: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  ai_draft: { label: "AI Draft", classes: "bg-violet-50 text-violet-800 border-violet-200" },
  user_input: { label: "Needs Input", classes: "bg-amber-50 text-amber-900 border-amber-200" },
};

export default function AutoApplyWorkspaceClient({
  initialJob,
  baseResume,
  initialCoverLetter,
  initialSession,
  initialDuplicateCheck,
  linkedInTodayCount,
  dailyWarnLimit,
  isServerless,
}: AutoApplyWorkspaceClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const source = searchParams.get("source") || `/jobs/${initialJob.job_id}`;

  const [job, setJob] = useState<Job>(initialJob);
  const [coverLetter, setCoverLetter] = useState<CoverLetter | null>(initialCoverLetter);
  const [attachCoverLetter, setAttachCoverLetter] = useState<boolean>(Boolean(initialCoverLetter));
  const [session, setSession] = useState<ApplicationSession | null>(initialSession);
  const [editableFields, setEditableFields] = useState<NormalizedFormField[]>(
    initialSession?.field_drafts || []
  );

  const [isLaunching, setIsLaunching] = useState(false);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [isTailoring, setIsTailoring] = useState(false);
  const [isGeneratingCL, setIsGeneratingCL] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hasCustomResume = Boolean(
    job.customized_resume_id || job.customized_resumes?.id || job.resume_link
  );
  const hasApplyUrl = Boolean(resolveJobListingUrl(job));

  // Sync editableFields when session updates from worker
  useEffect(() => {
    if (session?.field_drafts) {
      setEditableFields((prev) => {
        if (session.state !== "ready_for_review" || prev.length === 0) {
          return session.field_drafts;
        }
        // Preserve in-progress user typing during ready_for_review on same step
        const prevMap = new Map(prev.map((f) => [`${f.stepIndex}:${f.fieldId}`, f]));
        return session.field_drafts.map((incoming) => {
          const existing = prevMap.get(`${incoming.stepIndex}:${incoming.fieldId}`);
          return existing && existing.stepIndex === session.current_step_index
            ? { ...incoming, value: existing.value, saveToAnswerBank: existing.saveToAnswerBank }
            : incoming;
        });
      });
    }
  }, [session?.id, session?.state, session?.updated_at, session?.current_step_index]);

  // Realtime + polling sync while session is active
  useEffect(() => {
    if (!session?.id) return;
    const activeStates: ApplicationSessionState[] = [
      "preparing",
      "in_progress",
      "waiting_for_user_input",
      "ready_for_review",
      "approved_to_fill",
      "awaiting_final_approval",
      "submission_verification_required",
    ];
    if (!activeStates.includes(session.state)) return;

    let supabase: ReturnType<typeof createClient> | null = null;
    try {
      supabase = createClient();
    } catch {}

    const channel = supabase
      ?.channel(`apply-session-${session.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "application_sessions",
          filter: `id=eq.${session.id}`,
        },
        (payload) => {
          if (payload.new) {
            setSession(payload.new as ApplicationSession);
          }
        }
      )
      .subscribe();

    const pollInterval = setInterval(async () => {
      try {
        const res = await fetch(`/api/auto-apply/sessions/${session.id}`);
        if (res.ok) {
          const data = await res.json();
          if (data.session) setSession(data.session);
        }
      } catch {}
    }, 2000);

    return () => {
      clearInterval(pollInterval);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [session?.id, session?.state]);

  const handleTailorResume = async () => {
    setIsTailoring(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/customize-resume`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to tailor resume");
      setJob((prev) => ({
        ...prev,
        customized_resume_id: data.customized_resume_id,
        resume_link: data.resume_link,
      }));
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsTailoring(false);
    }
  };

  const handleGenerateCoverLetter = async () => {
    setIsGeneratingCL(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/cover-letter`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tone: "confident_professional" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate cover letter");
      setCoverLetter(data.cover_letter);
      setAttachCoverLetter(true);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsGeneratingCL(false);
    }
  };

  const handleLaunchSession = async () => {
    setIsLaunching(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auto-apply/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job_id: job.job_id,
          customized_resume_id: job.customized_resume_id || null,
          cover_letter_id: attachCoverLetter && coverLetter ? coverLetter.id : null,
          include_cover_letter: attachCoverLetter,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to start Auto Apply session.");
      }
      setSession(data.session);
      setEditableFields(data.session.field_drafts || []);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsLaunching(false);
    }
  };

  const handleSessionAction = async (
    action:
      | "approve_step_fill"
      | "resume_after_blocker"
      | "confirm_submitted"
      | "mark_not_submitted"
      | "cancel",
    extraBody: Record<string, any> = {}
  ) => {
    if (!session) return;
    setIsSubmittingAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/auto-apply/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extraBody }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed action ${action}`);
      setSession(data.session);
      if (action === "confirm_submitted") {
        setJob((prev) => ({ ...prev, status: "applied" }));
        router.refresh();
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const updateEditableField = (
    stepIndex: number,
    fieldId: string,
    patch: Partial<NormalizedFormField>
  ) => {
    setEditableFields((prev) =>
      prev.map((f) =>
        f.stepIndex === stepIndex && f.fieldId === fieldId ? { ...f, ...patch } : f
      )
    );
  };

  const currentStepFields = useMemo(() => {
    if (!session) return [];
    const targetStep = session.current_step_index ?? 0;
    const scoped = editableFields.filter((f) => f.stepIndex === targetStep);
    return scoped.length > 0 ? scoped : editableFields;
  }, [editableFields, session]);

  const attentionFields = currentStepFields.filter(
    (f) => f.tier >= 4 || f.isSensitive || !f.userConfirmed || f.warnings.length > 0
  );
  const aiFields = currentStepFields.filter(
    (f) => f.tier === 3 && !f.isSensitive && f.userConfirmed && f.warnings.length === 0
  );
  const verifiedFields = currentStepFields.filter(
    (f) => f.tier <= 2 && !f.isSensitive && f.userConfirmed && f.warnings.length === 0
  );

  const missingRequiredInStep = currentStepFields.some(
    (f) => f.required && f.controlType !== "checkbox" && !String(f.value || "").trim()
  );

  const canStartNewSession =
    !session || ["failed", "cancelled"].includes(session.state);

  const badge = session
    ? STATE_BADGE[session.state] || STATE_BADGE.not_started
    : STATE_BADGE.not_started;

  const renderFieldRow = (field: NormalizedFormField) => {
    const chip = PROVENANCE_CHIP[field.provenance] || PROVENANCE_CHIP.user_input;
    const isEditable = session?.state === "ready_for_review";

    return (
      <div
        key={`${field.stepIndex}:${field.fieldId}`}
        className={`p-4 rounded-xl border space-y-2.5 ${
          field.warnings.length > 0 || (field.required && !field.value)
            ? "border-amber-200 bg-amber-50/30"
            : "border-zinc-200 bg-white"
        }`}
      >
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="space-y-0.5 flex-1 min-w-[200px]">
            <label className="text-xs sm:text-sm font-semibold text-zinc-900 block">
              {field.label}
              {field.required && <span className="text-rose-600 ml-1">*</span>}
            </label>
            {field.provenanceDetail && (
              <span className="text-[11px] text-zinc-500 block">
                Source: {field.provenanceDetail}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${chip.classes}`}>
              {chip.label}
            </span>
            {field.isSensitive && (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
                Sensitive — Confirm
              </span>
            )}
            {field.verifiedLanded && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                Landed
              </span>
            )}
          </div>
        </div>

        {/* Control editor */}
        {field.controlType === "textarea" ? (
          <textarea
            rows={3}
            disabled={!isEditable}
            value={field.value}
            onChange={(e) =>
              updateEditableField(field.stepIndex, field.fieldId, { value: e.target.value })
            }
            placeholder="Enter your answer..."
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-zinc-300 bg-white text-zinc-900 disabled:bg-zinc-50 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
          />
        ) : field.options && field.options.length > 0 && field.controlType !== "checkbox" ? (
          <select
            disabled={!isEditable}
            value={field.value}
            onChange={(e) =>
              updateEditableField(field.stepIndex, field.fieldId, { value: e.target.value })
            }
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-zinc-300 bg-white text-zinc-900 disabled:bg-zinc-50"
          >
            <option value="">-- Select an option --</option>
            {field.options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        ) : field.controlType === "checkbox" ? (
          <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              disabled={!isEditable}
              checked={/^(true|yes|1|checked)$/i.test(field.value)}
              onChange={(e) =>
                updateEditableField(field.stepIndex, field.fieldId, {
                  value: e.target.checked ? "Yes" : "No",
                })
              }
              className="rounded border-zinc-300 text-indigo-600"
            />
            <span>Checked / Agree</span>
          </label>
        ) : (
          <input
            type="text"
            disabled={!isEditable}
            value={field.value}
            onChange={(e) =>
              updateEditableField(field.stepIndex, field.fieldId, { value: e.target.value })
            }
            placeholder="Enter value..."
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-zinc-300 bg-white text-zinc-900 disabled:bg-zinc-50 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
          />
        )}

        {/* Warnings + Save to Answer Bank */}
        <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
          <div className="space-y-1">
            {field.warnings.map((w, idx) => (
              <p key={idx} className="text-[11px] font-medium text-amber-800 flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                {w}
              </p>
            ))}
          </div>

          {isEditable && field.tier >= 3 && (
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 cursor-pointer ml-auto">
              <input
                type="checkbox"
                checked={Boolean(field.saveToAnswerBank)}
                onChange={(e) =>
                  updateEditableField(field.stepIndex, field.fieldId, {
                    saveToAnswerBank: e.target.checked,
                  })
                }
                className="rounded border-indigo-300 text-indigo-600"
              />
              Save to Answer Bank
            </label>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Top Return Bar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link
          href={source}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-indigo-700 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/settings?tab=apply_profile"
            className="text-xs font-semibold text-indigo-700 hover:underline"
          >
            Application Profile & Answer Bank
          </Link>
        </div>
      </div>

      {/* Main Header Card */}
      <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-xs p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                <ShieldCheck className="h-3.5 w-3.5" />
                Human-Approved Auto Apply
              </span>
              {session?.ats_provider && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-100 text-zinc-700 uppercase">
                  {session.ats_provider.replace(/_/g, " ")}
                </span>
              )}
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${badge.classes}`}>
                {badge.label}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-900">{job.job_title}</h1>
            <p className="text-sm text-zinc-600">
              <span className="font-semibold text-zinc-800">{job.company}</span>
              {" · "}
              {job.location || "Unspecified"}
            </p>
          </div>

          {session?.target_apply_url && (
            <a
              href={session.target_apply_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 shrink-0"
            >
              <span>Open Destination URL</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        {/* Document Readiness Bar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-zinc-100">
          <div className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/70 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <FileCheck2 className={`h-5 w-5 ${hasCustomResume ? "text-emerald-600" : "text-amber-600"}`} />
              <div>
                <p className="text-xs font-bold text-zinc-900">
                  {hasCustomResume ? "Tailored Resume Selected" : "Master Resume (Not Yet Tailored)"}
                </p>
                <p className="text-[11px] text-zinc-500">
                  Compiled on demand via PDFKit
                </p>
              </div>
            </div>
            {!hasCustomResume && canStartNewSession && (
              <button
                type="button"
                onClick={handleTailorResume}
                disabled={isTailoring}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-purple-600 hover:bg-purple-700 text-white disabled:opacity-50 cursor-pointer"
              >
                {isTailoring ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Tailor First
              </button>
            )}
          </div>

          <div className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/70 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Mail className={`h-5 w-5 ${coverLetter ? "text-violet-600" : "text-zinc-400"}`} />
              <div>
                <p className="text-xs font-bold text-zinc-900">
                  {coverLetter ? "Cover Letter Ready" : "No Cover Letter Generated"}
                </p>
                {coverLetter ? (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 cursor-pointer mt-0.5">
                    <input
                      type="checkbox"
                      disabled={!canStartNewSession}
                      checked={attachCoverLetter}
                      onChange={(e) => setAttachCoverLetter(e.target.checked)}
                      className="rounded border-zinc-300 text-indigo-600"
                    />
                    Attach if ATS supports cover letters
                  </label>
                ) : (
                  <p className="text-[11px] text-zinc-500">Optional — only attached if ATS accepts it</p>
                )}
              </div>
            </div>
            {!coverLetter && canStartNewSession && (
              <button
                type="button"
                onClick={handleGenerateCoverLetter}
                disabled={isGeneratingCL}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-violet-600 hover:bg-violet-700 text-white disabled:opacity-50 cursor-pointer"
              >
                {isGeneratingCL ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                Draft Letter
              </button>
            )}
          </div>
        </div>

        {/* Warnings: Missing URL / Serverless / Duplicate / LinkedIn Soft Cap */}
        {!hasApplyUrl && (
          <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-900 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <span>
              Auto Apply is disabled because this job does not have an application URL (for example, it was manually imported without a posting link).
            </span>
          </div>
        )}

        {isServerless && (
          <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-900 flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <span>
              Browser automation requires running JobTrack locally via <code>start.bat</code> or <code>start.sh</code> (<code>http://localhost:3000</code>). Serverless cloud hosts cannot launch a desktop browser.
            </span>
          </div>
        )}

        {job.provider === "linkedin" && linkedInTodayCount >= dailyWarnLimit && canStartNewSession && (
          <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Safety notice: You have started <strong>{linkedInTodayCount}</strong> LinkedIn Easy Apply session(s) in the last 24 hours (soft limit: {dailyWarnLimit}). Consider spacing out LinkedIn applications to protect your account.
            </span>
          </div>
        )}

        {initialDuplicateCheck.isDuplicate && canStartNewSession && (
          <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{initialDuplicateCheck.reason}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-900 font-medium">
            {errorMsg}
          </div>
        )}

        {/* Launch Button */}
        {canStartNewSession && (
          <div className="flex items-center justify-between gap-3 flex-wrap pt-2">
            <p className="text-xs text-zinc-500">
              JobTrack will open a visible Chromium browser window (Chrome, Edge, or Brave), inspect the form, fill verified fields, and pause for your final review before submission.
            </p>
            <button
              type="button"
              onClick={handleLaunchSession}
              disabled={isLaunching || isServerless || !baseResume || !hasApplyUrl || initialDuplicateCheck.isDuplicate}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {isLaunching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              <span>{session ? "Restart Auto Apply Session" : "Launch Browser & Prepare Application"}</span>
            </button>
          </div>
        )}
      </div>

      {/* Live Session Panel */}
      {session && (
        <div className="space-y-5">
          {/* Status / Blocker / Final Approval Callout */}
          {(session.state === "preparing" || session.state === "in_progress" || session.state === "approved_to_fill") && (
            <div className="p-5 rounded-2xl border border-indigo-200 bg-indigo-50/70 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Loader2 className="h-5 w-5 text-indigo-600 animate-spin shrink-0" />
                <div>
                  <p className="text-sm font-bold text-indigo-950">
                    {session.current_step_label || "Inspecting application page..."}
                  </p>
                  <p className="text-xs text-indigo-700">
                    {session.tab_binding?.browserName
                      ? `Connected to ${session.tab_binding.browserName}.`
                      : "Starting browser CDP session..."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSessionAction("cancel")}
                disabled={isSubmittingAction}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
              >
                <Square className="h-3.5 w-3.5" />
                Cancel
              </button>
            </div>
          )}

          {session.state === "waiting_for_user_input" && (
            <div className="p-5 rounded-2xl border border-amber-300 bg-amber-50 space-y-3">
              <div className="flex items-start gap-3">
                <Chrome className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <p className="text-sm font-bold text-amber-950">
                    Browser Attention Required ({session.blocker_type?.replace(/_/g, " ") || "action needed"})
                  </p>
                  <p className="text-xs text-amber-900">
                    {session.blocker_message ||
                      "Complete the sign-in, MFA, or CAPTCHA prompt in the opened browser window, then click Resume."}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {session.ats_provider !== "unsupported_singpass" && (
                  <button
                    type="button"
                    onClick={() => handleSessionAction("resume_after_blocker")}
                    disabled={isSubmittingAction}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" />
                    I Completed This Step — Resume
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSessionAction("cancel")}
                  disabled={isSubmittingAction}
                  className="px-3 py-2 rounded-lg border border-amber-300 bg-white text-amber-900 text-xs font-semibold cursor-pointer"
                >
                  Cancel Session
                </button>
              </div>
            </div>
          )}

          {session.state === "awaiting_final_approval" && (
            <div className="p-6 rounded-2xl border-2 border-emerald-400 bg-emerald-50/80 space-y-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-6 w-6 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <p className="text-base font-bold text-emerald-950">
                    Ready for Final Submission in {session.tab_binding?.browserName || "Your Browser"}
                  </p>
                  <p className="text-xs sm:text-sm text-emerald-900 leading-relaxed">
                    {session.blocker_message ||
                      "All approved fields and documents are populated. Review the live form in your browser window and click Submit directly there. JobTrack is watching that tab for confirmation."}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 flex-wrap pt-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-white px-3 py-1.5 rounded-lg border border-emerald-200">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                  Watching browser tab for ATS confirmation...
                </span>
                <button
                  type="button"
                  onClick={() => handleSessionAction("confirm_submitted")}
                  disabled={isSubmittingAction}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                >
                  I Submitted — Mark Applied
                </button>
                <button
                  type="button"
                  onClick={() => handleSessionAction("cancel")}
                  disabled={isSubmittingAction}
                  className="px-3 py-1.5 rounded-lg border border-zinc-300 bg-white text-zinc-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {session.state === "submission_verification_required" && (
            <div className="p-6 rounded-2xl border-2 border-amber-400 bg-amber-50 space-y-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-6 w-6 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-base font-bold text-amber-950">Submission Verification Required</p>
                  <p className="text-xs sm:text-sm text-amber-900">
                    {session.blocker_message ||
                      "Please confirm whether the ATS displayed a submission confirmation (or after entering your email verification code)."}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleSessionAction("confirm_submitted")}
                  disabled={isSubmittingAction}
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                >
                  Yes, Application Was Submitted
                </button>
                <button
                  type="button"
                  onClick={() => handleSessionAction("mark_not_submitted")}
                  disabled={isSubmittingAction}
                  className="px-4 py-2 rounded-lg border border-rose-300 bg-white text-rose-700 text-xs font-semibold cursor-pointer"
                >
                  No, It Was Not Submitted
                </button>
              </div>
            </div>
          )}

          {session.state === "submitted" && (
            <div className="p-6 rounded-2xl border border-emerald-300 bg-emerald-50 space-y-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-6 w-6 text-emerald-700 shrink-0" />
                <div className="space-y-1">
                  <p className="text-base font-bold text-emerald-950">Application Verified & Tracked</p>
                  <p className="text-xs text-emerald-800">
                    Confirmed via {session.submission_evidence?.method || "confirmation"} at{" "}
                    {session.submission_evidence?.confirmedAt
                      ? new Date(session.submission_evidence.confirmedAt).toLocaleString()
                      : "just now"}
                    .
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href="/jobs/applied"
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                >
                  View in Applied Tracker
                </Link>
              </div>
            </div>
          )}

          {session.state === "failed" && session.error_message && (
            <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-900">
              <strong>Session Failed:</strong> {session.error_message}
            </div>
          )}

          {/* Field-by-Field Review Panel */}
          {currentStepFields.length > 0 && (
            <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-xs p-6 space-y-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-base font-bold text-zinc-900">
                    Application Fields ({session.current_step_label || "Current Step"})
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Review every populated value and its verified source before injecting into the browser.
                  </p>
                </div>
                {session.state === "ready_for_review" && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSessionAction("cancel")}
                      disabled={isSubmittingAction}
                      className="px-3 py-2 rounded-lg border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isSubmittingAction || missingRequiredInStep}
                      onClick={() =>
                        handleSessionAction("approve_step_fill", {
                          field_drafts: editableFields,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {isSubmittingAction ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      <span>Approve & Fill Into Browser</span>
                    </button>
                  </div>
                )}
              </div>

              {missingRequiredInStep && session.state === "ready_for_review" && (
                <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  Fill in all required fields marked with <span className="text-rose-600 font-bold">*</span> before proceeding.
                </div>
              )}

              {attentionFields.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800">
                    Needs Your Confirmation / Input ({attentionFields.length})
                  </h3>
                  <div className="space-y-2.5">{attentionFields.map(renderFieldRow)}</div>
                </div>
              )}

              {aiFields.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-violet-800">
                    AI-Drafted Answers ({aiFields.length})
                  </h3>
                  <div className="space-y-2.5">{aiFields.map(renderFieldRow)}</div>
                </div>
              )}

              {verifiedFields.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                    Verified Profile & Saved Answers ({verifiedFields.length})
                  </h3>
                  <div className="space-y-2.5">{verifiedFields.map(renderFieldRow)}</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
