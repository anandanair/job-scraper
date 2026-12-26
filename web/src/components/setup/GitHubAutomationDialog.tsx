"use client";

import { GitFork } from "lucide-react";
import { AppDialog, AppDialogHeader } from "@/components/ui/app-dialog";
import { GitHubConnect, type GitHubConnectProps } from "./GitHubConnect";

interface GitHubAutomationDialogProps extends Omit<GitHubConnectProps, "onClose"> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Looking for jobs on GitHub instead of on this computer. For setup and Settings → Finding Jobs. */
export function GitHubAutomationDialog({ open, onOpenChange, ...connect }: GitHubAutomationDialogProps) {
  return (
    <AppDialog open={open} onOpenChange={onOpenChange} size="lg">
      <AppDialogHeader
        title="Look for jobs on GitHub"
        description="So this computer doesn't have to be on. You need a free GitHub account."
        icon={<GitFork className="size-5" />}
        tone="brand"
      />
      {open && <GitHubConnect {...connect} onClose={() => onOpenChange(false)} />}
    </AppDialog>
  );
}
