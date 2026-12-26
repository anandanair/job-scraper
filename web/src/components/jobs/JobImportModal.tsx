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

import { AppSelect } from "@/components/ui/app-select";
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
          `/jobs/${jobId}?source=${encodeURIComponent(`/jobs/matches?selectedJobId=${jobId}`)}`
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
        title="Add a job"
        description="Found a job somewhere else? Add it here to see how well you match and tailor your resume."
      />

      {/* Tab Switcher */}
      <AppDialogSubHeader className="bg-card pt-1 pb-3">
        <div className="inline-flex items-center gap-0.5 rounded-full border border-border/70 bg-muted/70 p-0.5" role="tablist">
          {(
            [
              { id: "url", label: "Paste a link", icon: LinkIcon },
              { id: "manual", label: "Paste the text", icon: FileText },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              disabled={isLoading}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 max-md:h-11 max-md:text-sm ${
                activeTab === id
                  ? "bg-card text-foreground shadow-sm ring-1 ring-border/60"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon size={14} className={activeTab === id ? "text-primary" : ""} />
              {label}
            </button>
          ))}
        </div>
      </AppDialogSubHeader>

      {/* Form Body + Sticky Footer */}
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <AppDialogBody className="space-y-4">
          {/* What is being added stays as it is until it is done. */}
          <fieldset disabled={isLoading} className="min-w-0 space-y-4 disabled:opacity-60">
            {activeTab === "url" ? (
              <div className="space-y-3">
                <label className="block text-sm font-medium text-foreground-secondary">
                  Link to the job post
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://www.linkedin.com/jobs/view/... or Greenhouse, Lever, etc."
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground transition-all focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/25 focus:ring-primary/20"
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Works with LinkedIn, MyCareersFuture, Greenhouse, Lever, Ashby and most company career pages. We copy the job description and score it against your resume.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Job title *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Senior Full Stack Engineer"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/25 focus:ring-primary/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Company *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Stripe, Figma, etc."
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/25 focus:ring-primary/20"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Location
                    </label>
                    <input
                      type="text"
                      placeholder="Singapore or Remote"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/25 focus:ring-primary/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Work type
                    </label>
                    <AppSelect
                      value={workplaceType}
                      onValueChange={(v) => setWorkplaceType(v as typeof workplaceType)}
                      aria-label="Work type"
                      disabled={isLoading}
                      options={[
                        { value: "remote", label: "100% Remote" },
                        { value: "hybrid", label: "Hybrid" },
                        { value: "onsite", label: "On-Site" },
                      ]}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Job description *
                  </label>
                  <textarea
                    required
                    rows={6}
                    placeholder="Paste the requirements, responsibilities, and qualifications..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/25 focus:ring-primary/20"
                  />
                </div>
              </div>
            )}
          </fieldset>
        </AppDialogBody>

        <AppDialogFooter>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="inline-flex h-9 max-md:h-12 max-md:text-base items-center justify-center rounded-full border border-border/70 bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex h-9 max-md:h-12 max-md:flex-1 max-md:text-base items-center justify-center gap-2 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Adding and scoring…
              </>
            ) : (
              <>
                Add and score
                <ArrowRight size={15} />
              </>
            )}
          </button>
        </AppDialogFooter>
      </form>
    </AppDialog>
  );
}
