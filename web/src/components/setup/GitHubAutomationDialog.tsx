"use client";

import React from "react";
import { GitFork } from "lucide-react";
import { AppDialog, AppDialogBody, AppDialogHeader } from "@/components/ui/app-dialog";
import { Step5GitHub } from "./Step5GitHub";

interface GitHubAutomationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after the fork + secrets sync succeeded and the user chose to use GitHub. */
  onConnected?: () => void;
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
  llmApiKey?: string;
  llmModel?: string;
  llmTier?: "free" | "paid";
  llmProvider?: string;
  initialJobsPerDay?: number;
  initialResumesPerDay?: number;
}

/**
 * Guided "run in the cloud with GitHub" flow (fork the repo, push secrets), shared by
 * setup step 4 and Settings → Finding Jobs.
 */
export function GitHubAutomationDialog({
  open,
  onOpenChange,
  onConnected,
  ...stepProps
}: GitHubAutomationDialogProps) {
  return (
    <AppDialog open={open} onOpenChange={onOpenChange} size="2xl">
      <AppDialogHeader
        title="Run Shortlisted in the cloud with GitHub"
        description="Shortlisted looks for jobs once a day on GitHub's servers, even when this computer is off. You need a free GitHub account."
        icon={<GitFork className="size-5" />}
        tone="brand"
      />
      <AppDialogBody>
        {open && (
          <Step5GitHub
            {...stepProps}
            embedded
            onBack={() => onOpenChange(false)}
            onFinish={(result) => {
              onOpenChange(false);
              if (result?.connected) onConnected?.();
            }}
          />
        )}
      </AppDialogBody>
    </AppDialog>
  );
}
