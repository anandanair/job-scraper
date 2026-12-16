"use client";

import React, { useState, useEffect } from "react";
import { toast } from "sonner";
import {
  X,
  Send,
  Linkedin,
  Mail,
  Users,
  Copy,
  Check,
  Sparkles,
  RefreshCw,
  Loader2,
  CheckCircle2,
  SlidersHorizontal,
} from "lucide-react";
import { Job, OutreachVariants } from "@/types";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
} from "@/components/ui/app-dialog";

interface OutreachDrawerProps {
  job: Job;
  isOpen: boolean;
  onClose: () => void;
}

const TONE_OPTIONS = [
  {
    id: "direct_impactful",
    label: "Direct & Impactful",
    desc: "Concise, value-focused pitch solving immediate team pain points",
  },
  {
    id: "friendly_warm",
    label: "Warm & Conversational",
    desc: "Approachable, relationship-first tone focusing on shared interests",
  },
  {
    id: "executive",
    label: "Strategic / Executive",
    desc: "High-level, leadership-oriented, emphasizing organizational alignment",
  },
];

export function OutreachDrawer({ job, isOpen, onClose }: OutreachDrawerProps) {
  const [activeTab, setActiveTab] = useState<"linkedin" | "cold_email" | "referral">("linkedin");
  const [recipientName, setRecipientName] = useState("");
  const [tone, setTone] = useState("direct_impactful");
  const [customNote, setCustomNote] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [outreach, setOutreach] = useState<OutreachVariants | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  // Reset when job changes
  useEffect(() => {
    setOutreach(null);
    setRecipientName("");
    setCustomNote("");
    setShowSettings(false);
  }, [job.job_id]);

  const fetchOutreach = async () => {
    setIsLoading(true);

    try {
      const res = await fetch(`/api/jobs/${job.job_id}/outreach`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientName: recipientName.trim(),
          tone,
          customNote: customNote.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate outreach");
      }

      setOutreach(data.outreach);
      setShowSettings(false);
    } catch (err: any) {
      toast.error(err.message || "Failed to generate outreach notes.");
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const selectedToneObj = TONE_OPTIONS.find((t) => t.id === tone) || TONE_OPTIONS[0];
  const linkedinLength = outreach?.linkedin_connection_note?.length || 0;

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      size="lg"
      dismissible={!isLoading}
    >
      <AppDialogHeader
        icon={<Send className="size-4.5" />}
        tone="brand"
        title="Outreach Copilot"
        description={
          <span>
            Direct networking notes for{" "}
            <span className="font-semibold text-slate-700">{job.job_title}</span> at{" "}
            <span className="font-semibold text-slate-700">{job.company}</span>
          </span>
        }
      />

      <AppDialogBody className="space-y-5">
        {/* View 1: Initial Setup / Configuration Screen (before generation) */}
        {!outreach && !isLoading && (
          <div className="space-y-5">
            <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/60 p-4 text-xs text-indigo-950">
              <span className="mb-0.5 block font-semibold">Customize Your Networking Angle</span>
              Select the recipient details and tone below. AI will tailor 3 high-converting networking notes (LinkedIn connection request, cold InMail, and referral request) aligned with your resume experience.
            </div>

            {/* Recruiter Name */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Recruiter / Hiring Manager Name (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Sarah Jenkins or Engineering Hiring Team"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {/* Tone Selection Cards */}
            <div>
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Select Tone
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {TONE_OPTIONS.map((opt) => {
                  const isSelected = tone === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTone(opt.id)}
                      className={`flex flex-col rounded-xl border p-3 text-left text-xs transition-all cursor-pointer ${
                        isSelected
                          ? "border-indigo-600 bg-indigo-50/50 text-indigo-950 ring-2 ring-indigo-600/15"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      <span className="flex items-center justify-between font-semibold">
                        {opt.label}
                        {isSelected && <CheckCircle2 className="ml-1.5 h-4 w-4 shrink-0 text-indigo-600" />}
                      </span>
                      <span className="mt-1 text-[11px] leading-snug text-slate-500">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Context / Notes */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Custom Context / Mention (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Mention mutual connection Alex, or our conversation at TechConf"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {/* Generate Button */}
            <button
              type="button"
              onClick={fetchOutreach}
              disabled={isLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles size={16} />
              Generate Outreach Notes
            </button>
          </div>
        )}

        {/* View 2: Loading State */}
        {isLoading && (
          <div className="flex flex-col items-center justify-center space-y-3 py-16 text-center text-slate-500">
            <Loader2 size={32} className="animate-spin text-indigo-600" />
            <p className="text-sm font-semibold text-slate-800">
              Crafting tailored outreach messages with AI...
            </p>
            <p className="text-xs text-slate-400">
              Generating LinkedIn note, cold email, and referral pitch in{" "}
              <span className="font-semibold text-slate-600">{selectedToneObj.label}</span> tone
            </p>
          </div>
        )}

        {/* View 3: Generated Results */}
        {!isLoading && outreach && (
          <div className="space-y-4">
            {/* Optional Settings Drawer / Quick Bar */}
            {showSettings ? (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="font-semibold text-slate-800">
                    Adjust Settings &amp; Regenerate
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium text-slate-600">
                      Recruiter Name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Sarah or Hiring Team"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-slate-600">Tone</label>
                    <select
                      value={tone}
                      onChange={(e) => setTone(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    >
                      {TONE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-600">
                    Custom Context (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Mention mutual connection Alex"
                    value={customNote}
                    onChange={(e) => setCustomNote(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={fetchOutreach}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 cursor-pointer"
                  >
                    <RefreshCw size={13} />
                    Regenerate
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-xs">
                <div className="flex items-center space-x-2 text-slate-600">
                  <span className="font-semibold text-slate-700">Tone:</span>
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
                    {selectedToneObj.label}
                  </span>
                  {recipientName && (
                    <span className="text-slate-500">
                      • To: <span className="font-medium text-slate-700">{recipientName}</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  <SlidersHorizontal size={13} />
                  Adjust Tone &amp; Details
                </button>
              </div>
            )}

            {/* Tab Selector */}
            <div className="flex gap-2 border-b border-slate-200">
              <button
                type="button"
                onClick={() => setActiveTab("linkedin")}
                className={`flex items-center gap-1.5 border-b-2 px-3 pb-2.5 text-sm font-semibold transition-all cursor-pointer ${
                  activeTab === "linkedin"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Linkedin size={15} />
                LinkedIn Note
                {linkedinLength > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      linkedinLength > 300
                        ? "bg-rose-100 text-rose-700"
                        : "bg-indigo-50 text-indigo-600"
                    }`}
                  >
                    {linkedinLength}/300
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("cold_email")}
                className={`flex items-center gap-1.5 border-b-2 px-3 pb-2.5 text-sm font-semibold transition-all cursor-pointer ${
                  activeTab === "cold_email"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Mail size={15} />
                Cold InMail / Email
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("referral")}
                className={`flex items-center gap-1.5 border-b-2 px-3 pb-2.5 text-sm font-semibold transition-all cursor-pointer ${
                  activeTab === "referral"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Users size={15} />
                Alumni / Referral
              </button>
            </div>

            {/* Display Active Tab Content */}
            {activeTab === "linkedin" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Connection Request Note (300 Char Limit)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(outreach.linkedin_connection_note, "linkedin")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 cursor-pointer"
                  >
                    {copiedKey === "linkedin" ? (
                      <>
                        <Check size={14} className="text-emerald-600" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy size={14} />
                        Copy Note
                      </>
                    )}
                  </button>
                </div>
                <div className="select-all whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/60 p-4 font-sans text-sm leading-relaxed text-slate-800">
                  {outreach.linkedin_connection_note}
                </div>
                <p className="text-xs text-slate-400">
                  Paste this into LinkedIn when clicking &quot;Add a note&quot; before sending a connection invitation to the recruiter.
                </p>
              </div>
            )}

            {activeTab === "cold_email" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Direct Pitch (~140 words)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(outreach.cold_inmail, "cold_email")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 cursor-pointer"
                  >
                    {copiedKey === "cold_email" ? (
                      <>
                        <Check size={14} className="text-emerald-600" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy size={14} />
                        Copy Email
                      </>
                    )}
                  </button>
                </div>
                <div className="select-all whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/60 p-4 font-sans text-sm leading-relaxed text-slate-800">
                  {outreach.cold_inmail}
                </div>
                <p className="text-xs text-slate-400">
                  Use this for direct LinkedIn InMail or a cold email to the hiring manager.
                </p>
              </div>
            )}

            {activeTab === "referral" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Warm Referral / Chat Request
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(outreach.referral_request, "referral")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 cursor-pointer"
                  >
                    {copiedKey === "referral" ? (
                      <>
                        <Check size={14} className="text-emerald-600" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy size={14} />
                        Copy Message
                      </>
                    )}
                  </button>
                </div>
                <div className="select-all whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/60 p-4 font-sans text-sm leading-relaxed text-slate-800">
                  {outreach.referral_request}
                </div>
                <p className="text-xs text-slate-400">
                  Send this to a current engineer or school alumni at the company to request an internal referral.
                </p>
              </div>
            )}
          </div>
        )}
      </AppDialogBody>

      <AppDialogFooter
        meta={
          outreach ? (
            <button
              type="button"
              onClick={() => setShowSettings((prev) => !prev)}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition-colors hover:text-slate-900 cursor-pointer"
            >
              <RefreshCw size={13} className={isLoading ? "animate-spin" : ""} />
              {showSettings ? "Hide Settings" : "Regenerate with New Settings"}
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
