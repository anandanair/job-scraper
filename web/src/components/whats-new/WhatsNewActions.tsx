"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, BellOff, Clock, Download, Loader2, RefreshCw } from "lucide-react";
import { loadUpdateStatus, runAppUpdate, updatePrefs } from "@/lib/app-update-client";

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
  const [stash, setStash] = useState(false);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<"starting" | "installing">("starting");

  const start = async () => {
    setRunning(true);
    const outcome = await runAppUpdate({
      tag: `v${version}`,
      version,
      stashLocalChanges: stash,
      onPhase: setPhase,
    });
    if (outcome.ok) {
      // Full reload: the restarted server serves a new build.
      window.location.assign(new URL("/whats-new?updated=1", window.location.origin).href);
      return;
    }
    setRunning(false);
    toast.error(outcome.message, {
      description:
        outcome.reason === "start-failed"
          ? undefined
          : "Details are in .jobtrack/last-update.log in your JobTrack folder.",
      duration: Infinity,
      action: outcome.reason === "timeout" ? undefined : { label: "Try again", onClick: () => void start() },
    });
  };

  const blocked = gitDirty && !stash;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={start}
          disabled={blocked || running}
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
              <span className="font-semibold">You have edited JobTrack&apos;s files.</span> To keep those
              edits safe, the update sets them aside first. You can bring them back with{" "}
              <code className="rounded bg-card/70 px-1 font-mono">git stash pop</code>.
            </p>
            <label className="flex cursor-pointer items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={stash}
                onChange={(e) => setStash(e.target.checked)}
                className="rounded border-warning/50 text-primary"
              />
              Set my edits aside and update
            </label>
          </div>
        </div>
      )}

      {running && <UpdatingScreen version={version} phase={phase} />}
    </div>
  );
}

/** Full-screen view while JobTrack updates and restarts. */
function UpdatingScreen({ version, phase }: { version: string; phase: "starting" | "installing" }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-100 flex items-center justify-center bg-background/90 p-6 backdrop-blur-md"
      style={{ animation: "var(--animate-pop-in)" }}
    >
      <div className="flex max-w-sm flex-col items-center gap-5 text-center">
        <div className="relative flex size-20 items-center justify-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-primary/15" />
          <span className="absolute inset-2 rounded-full border-2 border-primary/20" />
          <Loader2 className="size-9 animate-spin text-primary" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold tracking-tight text-foreground">Updating to v{version}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {phase === "starting"
              ? "Getting the update ready…"
              : "Downloading, installing and restarting JobTrack. This usually takes about a minute."}
          </p>
        </div>
        <p className="text-xs text-subtle-foreground">
          Keep this tab open. It reloads by itself when JobTrack is back.
        </p>
      </div>
    </div>
  );
}
