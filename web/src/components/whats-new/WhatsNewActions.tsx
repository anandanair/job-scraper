"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  BellOff,
  Check,
  ChevronDown,
  Clock,
  Download,
  Loader2,
  Minus,
  RefreshCw,
  RotateCcw,
  X,
} from "lucide-react";
import {
  initialProgress,
  loadUpdateStatus,
  runAppUpdate,
  updatePrefs,
  type UpdateOutcome,
  type UpdateProgress,
  type UpdateStepState,
} from "@/lib/app-update-client";
import { Checkbox } from "@/components/ui/checkbox";
import { DEMO_DISABLED_HINT, useDemoMode } from "@/components/demo/DemoProvider";

/** Records that the notes for this version have been seen. */
export function MarkWhatsNewSeen({ version }: { version: string }) {
  useEffect(() => {
    updatePrefs.markSeen(version);
  }, [version]);
  return null;
}

/** Re-checks GitHub for new versions, then tells the user what it found. */
export function CheckForUpdatesButton({ availableCount }: { availableCount: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const checked = searchParams.get("refresh") === "1";

  // After a manual check, report the result once and tidy the URL.
  useEffect(() => {
    if (!checked) return;
    if (availableCount > 0) {
      toast.info(
        availableCount === 1
          ? "A new version is ready to install."
          : `${availableCount} new versions are ready to install.`
      );
    } else {
      toast.success("You're on the latest version.");
    }
    loadUpdateStatus(true);
    router.replace(pathname, { scroll: false });
  }, [checked, availableCount, pathname, router]);

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(() => router.replace(`${pathname}?refresh=1`, { scroll: false }))}
      className="inline-flex h-9 items-center gap-2 self-start rounded-full border border-border/70 bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-60 sm:self-auto cursor-pointer"
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
      {pending ? "Checking…" : "Check for updates"}
    </button>
  );
}

/** Update / remind / skip controls for the newest available version. */
export function UpdatePanel({
  version,
  gitDirty,
}: {
  version: string;
  gitDirty: boolean;
}) {
  const { isDemo } = useDemoMode();
  const [stash, setStash] = useState(false);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [failure, setFailure] = useState<Extract<UpdateOutcome, { ok: false }> | null>(null);

  const start = async () => {
    setFailure(null);
    setProgress(initialProgress(Boolean(window.shortlistedDesktop?.installUpdate)));
    const outcome = await runAppUpdate({
      tag: `v${version}`,
      version,
      stashLocalChanges: stash,
      onProgress: setProgress,
    });
    if (outcome.ok) {
      // The desktop app restarts itself; the browser reloads into the new build.
      if (!window.shortlistedDesktop?.installUpdate) {
        window.location.assign(new URL("/whats-new?updated=1", window.location.origin).href);
      }
      return;
    }
    if (outcome.reason === "start-failed") {
      setProgress(null);
      toast.error(outcome.message, { duration: 10000 });
      return;
    }
    setFailure(outcome);
  };

  const blocked = gitDirty && !stash;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={start}
          disabled={blocked || Boolean(progress) || isDemo}
          title={isDemo ? DEMO_DISABLED_HINT : undefined}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
        >
          <Download className="size-4" />
          Update to v{version}
        </button>
        <button
          type="button"
          onClick={() => {
            updatePrefs.snooze();
            toast("We'll remind you tomorrow.");
          }}
          className="inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-card/70 hover:text-foreground cursor-pointer"
        >
          <Clock className="size-3.5" />
          Remind me tomorrow
        </button>
        <button
          type="button"
          onClick={() => {
            updatePrefs.skip(version);
            toast(`We won't remind you about v${version}.`, {
              description: "You can still update from this page any time.",
            });
          }}
          className="inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-card/70 hover:text-foreground cursor-pointer"
        >
          <BellOff className="size-3.5" />
          Skip this version
        </button>
      </div>

      {gitDirty && (
        <div className="flex max-w-xl gap-2.5 rounded-2xl border border-warning-border bg-warning-soft/70 p-3 text-xs text-warning-soft-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <div className="space-y-1.5">
            <p>
              <span className="font-semibold">You have edited Shortlisted&apos;s files.</span> To keep those
              edits safe, the update sets them aside first. You can bring them back with{" "}
              <code className="rounded bg-card/70 px-1 font-mono">git stash pop</code>.
            </p>
            <label className="flex cursor-pointer items-center gap-2 font-semibold">
              <Checkbox
                checked={stash}
                onCheckedChange={(checked) => setStash(checked)}
              />
              Set my edits aside and update
            </label>
          </div>
        </div>
      )}

      {progress && (
        <UpdatingScreen
          version={version}
          progress={progress}
          failure={failure}
          onRetry={start}
          onClose={() => {
            setProgress(null);
            setFailure(null);
          }}
        />
      )}
    </div>
  );
}

function StepIcon({ state }: { state: UpdateStepState }) {
  const base = "flex size-6 shrink-0 items-center justify-center rounded-full";
  switch (state) {
    case "done":
      return (
        <span className={`${base} bg-success text-success-foreground`}>
          <Check className="size-3.5" strokeWidth={3} />
        </span>
      );
    case "active":
      return (
        <span className={`${base} bg-primary-soft text-primary`}>
          <Loader2 className="size-3.5 animate-spin" />
        </span>
      );
    case "failed":
      return (
        <span className={`${base} bg-danger text-danger-foreground`}>
          <X className="size-3.5" strokeWidth={3} />
        </span>
      );
    case "warning":
      return (
        <span className={`${base} bg-warning text-warning-foreground`}>
          <AlertTriangle className="size-3.5" />
        </span>
      );
    case "skipped":
      return (
        <span className={`${base} border border-border text-subtle-foreground`}>
          <Minus className="size-3.5" />
        </span>
      );
    default:
      return <span className={`${base} border-2 border-border`} />;
  }
}

/** Full-screen view while Shortlisted updates, and the result if it didn't apply. */
function UpdatingScreen({
  version,
  progress,
  failure,
  onRetry,
  onClose,
}: {
  version: string;
  progress: UpdateProgress;
  failure: Extract<UpdateOutcome, { ok: false }> | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const target = progress.to || version;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-100 flex items-center justify-center bg-background/90 p-6 backdrop-blur-md"
      style={{ animation: "var(--animate-pop-in)" }}
    >
      <div className="w-full max-w-md rounded-3xl border border-border/70 bg-card p-6 shadow-lg sm:p-7">
        <div className="flex items-center gap-3.5">
          <div
            className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${
              failure ? "bg-warning-soft text-warning" : "bg-primary-soft text-primary"
            }`}
          >
            {failure ? <RotateCcw className="size-5" /> : <Download className="size-5" />}
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              {failure ? "The update didn't apply" : `Updating to v${target}`}
            </h2>
            <p className="text-sm text-muted-foreground">
              {failure
                ? failure.message.replace(/^The update didn't apply[.,]?\s*/i, "") || failure.message
                : "Usually about a minute. Keep this window open."}
            </p>
          </div>
        </div>

        <ol className="mt-6 space-y-3">
          {progress.steps.map((step) => (
            <li key={step.id} className="flex gap-3">
              <StepIcon state={step.state} />
              <div className="min-w-0 pt-0.5">
                <p
                  className={`text-sm font-semibold ${
                    step.state === "pending" || step.state === "skipped"
                      ? "text-muted-foreground"
                      : "text-foreground"
                  }`}
                >
                  {step.label}
                </p>
                {step.detail && (
                  <p className="text-xs leading-relaxed text-muted-foreground">{step.detail}</p>
                )}
              </div>
            </li>
          ))}
        </ol>

        {failure && (
          <div className="mt-6 space-y-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 cursor-pointer"
              >
                <RefreshCw className="size-3.5" />
                Try again
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 items-center rounded-full border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer"
              >
                Close
              </button>
              {failure.logTail && (
                <button
                  type="button"
                  onClick={() => setShowDetails((v) => !v)}
                  className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showDetails ? "Hide details" : "View details"}
                  <ChevronDown className={`size-3.5 transition-transform ${showDetails ? "rotate-180" : ""}`} />
                </button>
              )}
            </div>
            {showDetails && failure.logTail && (
              <pre className="dark max-h-48 overflow-auto rounded-xl bg-background p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground-secondary">
                {failure.logTail}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
