"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import {
  Link as LinkIcon,
  FileText,
  Sparkles,
  Loader2,
  ArrowRight,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
  AppDialogSubHeader,
} from "@/components/ui/app-dialog";

interface JobImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (jobId: string) => void;
}

export function JobImportModal({ isOpen, onClose, onSuccess }: JobImportModalProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"url" | "manual">("url");
  const [isLoading, setIsLoading] = useState(false);

  // URL mode state
  const [urlInput, setUrlInput] = useState("");

  // Manual mode state
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [workplaceType, setWorkplaceType] = useState<"remote" | "hybrid" | "onsite">("remote");

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const payload =
        activeTab === "url"
          ? { url: urlInput.trim() }
          : {
              title: title.trim(),
              company: company.trim(),
              location: location.trim(),
              description: description.trim(),
              workplace_type: workplaceType,
            };

      const res = await fetch("/api/jobs/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to import job");
      }

      const jobId = data.job?.job_id;
      onClose();
      if (onSuccess && jobId) {
        onSuccess(jobId);
      } else if (jobId) {
        router.push(
          `/jobs/${jobId}?source=${encodeURIComponent(`/jobs/new?selectedJobId=${jobId}`)}`
        );
      } else {
        router.refresh();
      }
    } catch (err: any) {
      toast.error(err.message || "An unexpected error occurred.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      size="lg"
      dismissible={!isLoading}
      className="sm:max-w-xl"
    >
      <AppDialogHeader
        icon={<Sparkles className="size-4.5" />}
        tone="brand"
        title="Import Dream Job"
        description="Paste any job link or raw description to score and tailor for it"
      />

      {/* Tab Switcher */}
      <AppDialogSubHeader className="flex gap-2 bg-card pt-2 pb-0">
        <button
          type="button"
          onClick={() => setActiveTab("url")}
          className={`flex items-center gap-2 border-b-2 px-3 pb-2.5 text-sm font-semibold transition-all cursor-pointer ${
            activeTab === "url"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground-secondary"
          }`}
        >
          <LinkIcon size={15} />
          Paste Job URL
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("manual")}
          className={`flex items-center gap-2 border-b-2 px-3 pb-2.5 text-sm font-semibold transition-all cursor-pointer ${
            activeTab === "manual"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground-secondary"
          }`}
        >
          <FileText size={15} />
          Paste Description
        </button>
      </AppDialogSubHeader>

      {/* Form Body + Sticky Footer */}
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <AppDialogBody className="space-y-4">
          {activeTab === "url" ? (
            <div className="space-y-3">
              <label className="block text-sm font-medium text-foreground-secondary">
                Job Posting URL
              </label>
              <input
                type="url"
                required
                placeholder="https://www.linkedin.com/jobs/view/... or Greenhouse, Lever, etc."
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                className="w-full rounded-xl border border-border bg-muted/70 px-3.5 py-2.5 text-sm text-foreground transition-all focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Supports LinkedIn, MyCareersFuture, Greenhouse, Lever, Ashby, or direct company career pages. We automatically extract and convert the JD into clean markdown and score it with AI.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Job Title *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Senior Full Stack Engineer"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/70 px-3 py-2 text-sm text-foreground focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Company Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Stripe, Figma, etc."
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/70 px-3 py-2 text-sm text-foreground focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Location
                  </label>
                  <input
                    type="text"
                    placeholder="Singapore or Remote"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/70 px-3 py-2 text-sm text-foreground focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Workplace Type
                  </label>
                  <select
                    value={workplaceType}
                    onChange={(e) => setWorkplaceType(e.target.value as any)}
                    className="w-full rounded-xl border border-border bg-muted/70 px-3 py-2 text-sm text-foreground focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="remote">100% Remote</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="onsite">On-Site</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Full Job Description *
                </label>
                <textarea
                  required
                  rows={6}
                  placeholder="Paste the requirements, responsibilities, and qualifications..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/70 px-3 py-2 text-sm text-foreground focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>
          )}
        </AppDialogBody>

        <AppDialogFooter>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-inverse px-4 text-xs font-semibold text-inverse-foreground shadow-xs transition-colors hover:bg-inverse-hover disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Importing &amp; Scoring...
              </>
            ) : (
              <>
                Import &amp; Score
                <ArrowRight size={15} />
              </>
            )}
          </button>
        </AppDialogFooter>
      </form>
    </AppDialog>
  );
}
