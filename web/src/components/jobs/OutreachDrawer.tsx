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
    label: "Direct",
    desc: "Short and to the point: what you can do for the team",
  },
  {
    id: "friendly_warm",
    label: "Friendly",
    desc: "Warm and personal, good for people you share something with",
  },
  {
    id: "executive",
    label: "Senior",
    desc: "Big picture and leadership, for senior roles",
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
      toast.error(err.message || "Couldn't write the messages.");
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
        title="Message someone at the company"
        description={
          <span>
            Short notes for{" "}
            <span className="font-semibold text-foreground-secondary">{job.job_title}</span> at{" "}
            <span className="font-semibold text-foreground-secondary">{job.company}</span>
          </span>
        }
      />

      <AppDialogBody className="space-y-5">
        {/* View 1: Initial Setup / Configuration Screen (before generation) */}
        {!outreach && !isLoading && (
          <div className="space-y-5">
            <p className="text-sm text-muted-foreground">Get three ready-to-send messages: a LinkedIn connection note, a direct message to the hiring manager, and a referral request. They only use facts from your resume.</p>

            {/* Writing to */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                Who are you writing to? (optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Sarah Jenkins or Engineering Hiring Team"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-subtle-foreground transition-all focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            {/* Tone Selection Cards */}
            <div>
              <label className="mb-2 block text-xs font-semibold text-muted-foreground">
                Style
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
                          ? "border-primary bg-primary-soft/50 text-primary-soft-foreground ring-2 ring-primary/15"
                          : "border-border bg-card text-foreground-secondary hover:border-border-strong"
                      }`}
                    >
                      <span className="flex items-center justify-between font-semibold">
                        {opt.label}
                        {isSelected && <CheckCircle2 className="ml-1.5 h-4 w-4 shrink-0 text-primary" />}
                      </span>
                      <span className="mt-1 text-[11px] leading-snug text-muted-foreground">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Context / Notes */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                Anything to mention? (optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Mention mutual connection Alex, or our conversation at TechConf"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-subtle-foreground transition-all focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            {/* Generate Button */}
            <button
              type="button"
              onClick={fetchOutreach}
              disabled={isLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-inverse px-4 py-3 text-sm font-semibold text-inverse-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles size={16} />
              Write my messages
            </button>
          </div>
        )}

        {/* View 2: Loading State */}
        {isLoading && (
          <div className="flex flex-col items-center justify-center space-y-3 py-16 text-center text-muted-foreground">
            <Loader2 size={32} className="animate-spin text-primary" />
            <p className="text-sm font-semibold text-foreground-secondary">
              Writing your messages…
            </p>
            <p className="text-xs text-subtle-foreground">
              Generating LinkedIn note, cold email, and referral pitch in{" "}
              <span className="font-semibold text-muted-foreground">{selectedToneObj.label}</span> tone
            </p>
          </div>
        )}

        {/* View 3: Generated Results */}
        {!isLoading && outreach && (
          <div className="space-y-4">
            {/* Optional Settings Drawer / Quick Bar */}
            {showSettings ? (
              <div className="space-y-3 rounded-xl border border-border bg-muted/80 p-4 text-xs">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="font-semibold text-foreground-secondary">
                    Change style and write again
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    className="text-subtle-foreground hover:text-muted-foreground cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium text-muted-foreground">
                      Writing to
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Sarah or Hiring Team"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-muted-foreground">Tone</label>
                    <select
                      value={tone}
                      onChange={(e) => setTone(e.target.value)}
                      className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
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
                  <label className="mb-1 block font-medium text-muted-foreground">
                    Anything to mention? (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Mention mutual connection Alex"
                    value={customNote}
                    onChange={(e) => setCustomNote(e.target.value)}
                    className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={fetchOutreach}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-inverse px-3 py-1.5 text-xs font-semibold text-inverse-foreground transition-colors hover:bg-primary/90 cursor-pointer"
                  >
                    <RefreshCw size={13} />
                    Write again
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between rounded-xl border border-border/80 bg-muted/70 p-2.5 text-xs">
                <div className="flex items-center space-x-2 text-muted-foreground">
                  <span className="font-semibold text-foreground-secondary">Tone:</span>
                  <span className="rounded-md bg-primary-soft px-2 py-0.5 font-medium text-primary-soft-foreground">
                    {selectedToneObj.label}
                  </span>
                  {recipientName && (
                    <span className="text-muted-foreground">
                      • To: <span className="font-medium text-foreground-secondary">{recipientName}</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary-soft-foreground cursor-pointer"
                >
                  <SlidersHorizontal size={13} />
                  Change style or details
                </button>
              </div>
            )}

            {/* Tab Selector */}
            <div className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-border/70 bg-muted/70 p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab("linkedin")}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === "linkedin"
                    ? "bg-card text-foreground shadow-sm ring-1 ring-border/60"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Linkedin size={15} />
                LinkedIn note
                {linkedinLength > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      linkedinLength > 300
                        ? "bg-danger/12 text-danger-soft-foreground"
                        : "bg-primary-soft text-primary"
                    }`}
                  >
                    {linkedinLength}/300
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("cold_email")}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === "cold_email"
                    ? "bg-card text-foreground shadow-sm ring-1 ring-border/60"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Mail size={15} />
                Direct message
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("referral")}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === "referral"
                    ? "bg-card text-foreground shadow-sm ring-1 ring-border/60"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Users size={15} />
                Referral request
              </button>
            </div>

            {/* Display Active Tab Content */}
            {activeTab === "linkedin" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Connection note (LinkedIn allows 300 characters)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(outreach.linkedin_connection_note, "linkedin")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary-soft px-2.5 py-1.5 text-xs font-semibold text-primary-soft-foreground transition-colors hover:bg-primary/12 cursor-pointer"
                  >
                    {copiedKey === "linkedin" ? (
                      <>
                        <Check size={14} className="text-success" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy size={14} />
                        Copy Note
                      </>
                    )}
                  </button>
                </div>
                <div className="select-all whitespace-pre-wrap rounded-xl border border-border bg-muted/60 p-4 font-sans text-sm leading-relaxed text-foreground-secondary">
                  {outreach.linkedin_connection_note}
                </div>
                <p className="text-xs text-subtle-foreground">
                  Paste this into LinkedIn when clicking &quot;Add a note&quot; before sending a connection invitation to the recruiter.
                </p>
              </div>
            )}

            {activeTab === "cold_email" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Message to the hiring manager (about 140 words)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(outreach.cold_inmail, "cold_email")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary-soft px-2.5 py-1.5 text-xs font-semibold text-primary-soft-foreground transition-colors hover:bg-primary/12 cursor-pointer"
                  >
                    {copiedKey === "cold_email" ? (
                      <>
                        <Check size={14} className="text-success" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy size={14} />
                        Copy Email
                      </>
                    )}
                  </button>
                </div>
                <div className="select-all whitespace-pre-wrap rounded-xl border border-border bg-muted/60 p-4 font-sans text-sm leading-relaxed text-foreground-secondary">
                  {outreach.cold_inmail}
                </div>
                <p className="text-xs text-subtle-foreground">
                  Send this as a LinkedIn message or an email to the hiring manager.
                </p>
              </div>
            )}

            {activeTab === "referral" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Ask for a referral or a quick chat
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(outreach.referral_request, "referral")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary-soft px-2.5 py-1.5 text-xs font-semibold text-primary-soft-foreground transition-colors hover:bg-primary/12 cursor-pointer"
                  >
                    {copiedKey === "referral" ? (
                      <>
                        <Check size={14} className="text-success" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy size={14} />
                        Copy Message
                      </>
                    )}
                  </button>
                </div>
                <div className="select-all whitespace-pre-wrap rounded-xl border border-border bg-muted/60 p-4 font-sans text-sm leading-relaxed text-foreground-secondary">
                  {outreach.referral_request}
                </div>
                <p className="text-xs text-subtle-foreground">
                  Send this to someone who works there, like a former classmate or colleague, to ask for a referral.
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
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
            >
              <RefreshCw size={13} className={isLoading ? "animate-spin" : ""} />
              {showSettings ? "Hide options" : "Change style and write again"}
            </button>
          ) : (
            <span>Pick a style, then write your messages</span>
          )
        }
      >
        <button
          type="button"
          onClick={onClose}
          disabled={isLoading}
          className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
        >
          Done
        </button>
      </AppDialogFooter>
    </AppDialog>
  );
}
