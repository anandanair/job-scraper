"use client";

import React, { useRef, useState } from "react";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface RestoreBackupButtonProps {
  className?: string;
  children?: React.ReactNode;
  disabled?: boolean;
}

/**
 * "Restore from a backup": pick a file from "Download a backup", confirm, then the whole
 * app reloads on the restored data. Used on setup step 1 and in Settings → Data.
 */
export function RestoreBackupButton({ className, children, disabled }: RestoreBackupButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [restoring, setRestoring] = useState(false);

  const restore = async () => {
    if (!file) return;
    setRestoring(true);
    const id = toast.loading("Restoring your backup…");
    try {
      const res = await fetch("/api/data/restore", {
        method: "POST",
        headers: { "Content-Type": "application/gzip" },
        body: file,
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error || "The backup could not be restored.");
      toast.success("Backup restored", { id, description: "Reloading Shortlisted…" });
      setFile(null);
      setTimeout(() => window.location.assign("/"), 800);
    } catch (err) {
      toast.error("Couldn't restore the backup", {
        id,
        description: err instanceof Error ? err.message : String(err),
      });
      setRestoring(false);
      setFile(null);
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".gz,.tgz,application/gzip"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0] ?? null;
          e.target.value = "";
          if (picked) setFile(picked);
        }}
      />
      <button
        type="button"
        className={className}
        disabled={disabled || restoring}
        onClick={() => inputRef.current?.click()}
      >
        {children ?? (
          <>
            <Upload className="size-4" /> Restore from a backup
          </>
        )}
      </button>
      <ConfirmDialog
        open={Boolean(file)}
        onOpenChange={(open) => {
          if (!open && !restoring) setFile(null);
        }}
        tone="warning"
        title="Restore this backup?"
        description={
          <>
            This replaces everything in Shortlisted with the backup
            {file ? <> (<span className="font-medium text-foreground">{file.name}</span>)</> : null}.
          </>
        }
        confirmLabel="Restore"
        isConfirming={restoring}
        onConfirm={restore}
      />
    </>
  );
}
