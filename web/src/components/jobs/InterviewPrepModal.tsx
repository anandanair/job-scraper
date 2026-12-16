"use client";

import React, { useState, useEffect } from "react";
import { toast } from "sonner";
import {
  X,
  Award,
  BookOpen,
  HelpCircle,
  MessageSquare,
  Building2,
  RefreshCw,
  Loader2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  CheckCircle2,
  SlidersHorizontal,
} from "lucide-react";
import { Job, JobInterviewPrep } from "@/types";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
  AppDialogSubHeader,
} from "@/components/ui/app-dialog";

interface InterviewPrepModalProps {
  job: Job;
  isOpen: boolean;
  onClose: () => void;
}

const INTERVIEW_TONE_OPTIONS = [
  {
    id: "balanced",
    label: "Comprehensive & Balanced",
    desc: "Balanced mix of core technical architecture, system design, and STAR behavioral answers.",
  },
  {
    id: "technical",
    label: "Technical Deep-Dive",
    desc: "Rigorous technical questions, architectural trade-offs, coding patterns, and debugging mechanics.",
  },
  {
    id: "behavioral",
    label: "Behavioral & Leadership",
    desc: "Heavy emphasis on STAR frameworks, conflict resolution, leadership principles, and team culture.",
  },
  {
    id: "executive",
    label: "Executive & Strategic",
    desc: "Focus on business alignment, technical strategy, engineering leadership, and scaling challenges.",
  },
];

export function InterviewPrepModal({ job, isOpen, onClose }: InterviewPrepModalProps) {
  const [activeTab, setActiveTab] = useState<"technical" | "behavioral" | "reverse" | "brief">("technical");
  const [prep, setPrep] = useState<JobInterviewPrep | null>(null);
  const [isCheckingExisting, setIsCheckingExisting] = useState(false);
  const [hasCheckedExisting, setHasCheckedExisting] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [expandedTechIdx, setExpandedTechIdx] = useState<number | null>(0);
  const [tone, setTone] = useState<string>("balanced");
  const [customNotes, setCustomNotes] = useState<string>("");
  const [showSettings, setShowSettings] = useState(false);

  // Reset when job changes
  useEffect(() => {
    setPrep(null);
    setHasCheckedExisting(false);
    setShowSettings(false);
    setCustomNotes("");
  }, [job.job_id]);

  // Check if prep was already generated in the database (GET - does not call LLM)
  useEffect(() => {
    if (isOpen && !prep && !hasCheckedExisting) {
      const checkExisting = async () => {
        setIsCheckingExisting(true);
        try {
          const res = await fetch(`/api/jobs/${job.job_id}/interview-prep`);
          const data = await res.json();
          if (res.ok && data.prep) {
            setPrep(data.prep);
          }
        } catch (err) {
          console.warn("Could not check existing interview prep:", err);
        } finally {
          setIsCheckingExisting(false);
          setHasCheckedExisting(true);
        }
      };
      checkExisting();
    }
  }, [isOpen, job.job_id, prep, hasCheckedExisting]);

  const generatePrep = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/jobs/${job.job_id}/interview-prep`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          forceRefresh: true,
          tone,
          customNotes: customNotes.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate interview prep");
      }

      setPrep(data.prep);
      setShowSettings(false);
    } catch (err: any) {
      toast.error(err.message || "Failed to load interview preparation guide.");
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  const selectedToneObj =
    INTERVIEW_TONE_OPTIONS.find((t) => t.id === tone) || INTERVIEW_TONE_OPTIONS[0];

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      size="lg"
      dismissible={!isLoading}
      className="sm:max-w-3xl"
    >
      <AppDialogHeader
        icon={<Award className="size-5" />}
        tone="brand"
        title="AI Interview Prep Copilot"
        description={
          <span>
            Tailored interview preparation for{" "}
            <span className="font-semibold text-slate-700">{job.job_title}</span> at{" "}
            <span className="font-semibold text-slate-700">{job.company}</span>
          </span>
        }
      />

      {/* Tab Switcher - only show if prep exists and not in setup mode */}
      {prep && !isLoading && (
        <AppDialogSubHeader className="flex gap-2 overflow-x-auto bg-white pt-2 pb-0">
          <button
            type="button"
            onClick={() => setActiveTab("technical")}
            className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 pb-2.5 text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "technical"
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <BookOpen size={15} />
            Technical Questions ({prep?.technical_questions?.length || 5})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("behavioral")}
            className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 pb-2.5 text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "behavioral"
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <MessageSquare size={15} />
            Behavioral STAR Answers ({prep?.behavioral_star?.length || 5})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("reverse")}
            className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 pb-2.5 text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "reverse"
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <HelpCircle size={15} />
            Reverse Questions
          </button>
          {prep?.company_brief && (
            <button
              type="button"
              onClick={() => setActiveTab("brief")}
              className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 pb-2.5 text-sm font-semibold transition-all cursor-pointer ${
                activeTab === "brief"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Building2 size={15} />
              Company Brief
            </button>
          )}
        </AppDialogSubHeader>
      )}

      <AppDialogBody className="space-y-4">
        {/* State 0: Checking DB for existing prep */}
        {isCheckingExisting && (
          <div className="flex flex-col items-center justify-center space-y-3 py-16 text-center text-slate-500">
            <Loader2 size={28} className="animate-spin text-indigo-600" />
            <p className="text-sm font-medium">Checking for saved interview prep...</p>
          </div>
        )}

        {/* State 1: Setup / Configuration Screen (before generation) */}
        {!prep && !isLoading && !isCheckingExisting && (
          <div className="space-y-5">
            <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/60 p-4 text-xs text-indigo-950">
              <span className="mb-0.5 block font-semibold">Customize Your Interview Pack</span>
              Select your interview focus and tone below. AI will synthesize predicted technical questions, customized STAR behavioral talking points from your real experience, and smart reverse questions to ask the interviewer.
            </div>

            {/* Tone Selection Cards */}
            <div>
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Select Interview Tone &amp; Focus
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {INTERVIEW_TONE_OPTIONS.map((opt) => {
                  const isSelected = tone === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTone(opt.id)}
                      className={`flex flex-col rounded-xl border p-3.5 text-left text-xs transition-all cursor-pointer ${
                        isSelected
                          ? "border-indigo-600 bg-indigo-50/50 text-indigo-950 ring-2 ring-indigo-600/15"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      <span className="flex items-center justify-between text-sm font-semibold">
                        {opt.label}
                        {isSelected && <CheckCircle2 className="ml-1.5 h-4 w-4 shrink-0 text-indigo-600" />}
                      </span>
                      <span className="mt-1 text-xs leading-snug text-slate-500">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Focus / Notes */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Specific Focus or Target Areas (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Focus on distributed systems, or emphasize recent team lead accomplishments"
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {/* Generate Button */}
            <button
              type="button"
              onClick={generatePrep}
              disabled={isLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles size={16} />
              Generate Interview Pack
            </button>
          </div>
        )}

        {/* State 2: Loading State */}
        {isLoading && (
          <div className="flex flex-col items-center justify-center space-y-3 py-16 text-center text-slate-500">
            <Loader2 size={32} className="animate-spin text-indigo-600" />
            <p className="text-sm font-semibold text-slate-800">
              Synthesizing role-specific interview pack...
            </p>
            <p className="text-xs text-slate-400">
              Aligning JD requirements with your real projects and accomplishments in{" "}
              <span className="font-semibold text-slate-600">{selectedToneObj.label}</span> tone
            </p>
          </div>
        )}

        {/* State 3: Generated Guide */}
        {!isLoading && prep && (
          <div className="space-y-4">
            {/* Optional Settings Drawer / Quick Bar */}
            {showSettings ? (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="font-semibold text-slate-800">Adjust Tone &amp; Regenerate</span>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-600">
                    Interview Tone &amp; Focus
                  </label>
                  <select
                    value={tone}
                    onChange={(e) => setTone(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {INTERVIEW_TONE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label} — {opt.desc}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-600">
                    Custom Focus / Notes (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Focus on distributed databases, or system design trade-offs"
                    value={customNotes}
                    onChange={(e) => setCustomNotes(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={generatePrep}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 cursor-pointer"
                  >
                    <RefreshCw size={13} />
                    Regenerate Pack
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-xs">
                <div className="flex items-center space-x-2 text-slate-600">
                  <span className="font-semibold text-slate-700">Interview Tone:</span>
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
                    {selectedToneObj.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  <SlidersHorizontal size={13} />
                  Adjust Tone &amp; Focus
                </button>
              </div>
            )}

            {/* Tab 1: Technical Questions */}
            {activeTab === "technical" && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">
                  Predicted technical questions based on the specific architecture, tools, and responsibilities in this job description.
                </p>
                {(prep.technical_questions || []).map((tq, idx) => {
                  const isExpanded = expandedTechIdx === idx;
                  return (
                    <div
                      key={idx}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50 transition-all"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedTechIdx(isExpanded ? null : idx)}
                        className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-slate-100/60 cursor-pointer"
                      >
                        <div className="flex items-center space-x-3">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                            {idx + 1}
                          </span>
                          <div>
                            <span className="block text-xs font-semibold uppercase tracking-wider text-indigo-600">
                              {tq.topic}
                            </span>
                            <h4 className="text-sm font-semibold text-slate-900">{tq.question}</h4>
                          </div>
                        </div>
                        {isExpanded ? (
                          <ChevronUp size={16} className="text-slate-400" />
                        ) : (
                          <ChevronDown size={16} className="text-slate-400" />
                        )}
                      </button>
                      {isExpanded && (
                        <div className="border-t border-slate-100 bg-white px-4 pt-2 pb-3.5 text-xs leading-relaxed text-slate-700">
                          <span className="mb-1 block font-semibold text-slate-900">
                            Key Talking Points to Hit:
                          </span>
                          <p className="whitespace-pre-wrap">{tq.answer_guide}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Tab 2: Behavioral STAR Answers */}
            {activeTab === "behavioral" && (
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  High-impact behavioral questions mapped directly to the accomplishments and projects on your master resume.
                </p>
                {(prep.behavioral_star || []).map((b, idx) => (
                  <div
                    key={idx}
                    className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-center space-x-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700">
                        {idx + 1}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900">{b.question}</h4>
                    </div>
                    <div className="grid grid-cols-1 gap-2 pt-1 text-xs sm:grid-cols-4">
                      <div className="rounded-lg border border-sky-100 bg-sky-50/60 p-2.5">
                        <span className="mb-0.5 block font-bold text-sky-700">S (Situation)</span>
                        <span className="text-slate-700">{b.situation}</span>
                      </div>
                      <div className="rounded-lg border border-amber-100 bg-amber-50/60 p-2.5">
                        <span className="mb-0.5 block font-bold text-amber-700">T (Task)</span>
                        <span className="text-slate-700">{b.task}</span>
                      </div>
                      <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-2.5">
                        <span className="mb-0.5 block font-bold text-indigo-700">A (Action)</span>
                        <span className="text-slate-700">{b.action}</span>
                      </div>
                      <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-2.5">
                        <span className="mb-0.5 block font-bold text-emerald-700">R (Result)</span>
                        <span className="text-slate-700">{b.result}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Tab 3: Reverse Questions */}
            {activeTab === "reverse" && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">
                  Questions for you to ask the hiring team to evaluate team health, engineering excellence, and screen for red flags.
                </p>
                {(prep.reverse_questions || []).map((rq, idx) => (
                  <div
                    key={idx}
                    className="flex items-start space-x-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs text-slate-800"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700">
                      {idx + 1}
                    </span>
                    <span className="font-medium leading-relaxed">{rq}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Tab 4: Company Brief */}
            {activeTab === "brief" && prep.company_brief && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-sm leading-relaxed whitespace-pre-wrap text-slate-800">
                <h4 className="mb-2 font-bold text-slate-900">
                  Company Background &amp; Domain Context
                </h4>
                {prep.company_brief}
              </div>
            )}
          </div>
        )}
      </AppDialogBody>

      <AppDialogFooter
        meta={
          prep ? (
            <button
              type="button"
              onClick={() => setShowSettings((prev) => !prev)}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition-colors hover:text-slate-900 cursor-pointer"
            >
              <RefreshCw size={13} className={isLoading ? "animate-spin" : ""} />
              {showSettings ? "Hide Settings" : "Adjust Tone & Regenerate"}
            </button>
          ) : (
            <span>Select options above and click Generate</span>
          )
        }
      >
        <button
          type="button"
          onClick={onClose}
          disabled={isLoading}
          className="inline-flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
        >
          Done
        </button>
      </AppDialogFooter>
    </AppDialog>
  );
}
