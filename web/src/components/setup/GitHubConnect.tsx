"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, CheckCircle2, Clock, Copy, ExternalLink, Eye, EyeOff, GitFork, Loader2, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { AppDialogBody, AppDialogFooter } from "@/components/ui/app-dialog";
import { setupFieldLabel, setupGhostButton, setupPrimaryButton, setupSecondaryButton } from "./SetupLayout";

const TOKEN_URL = "https://github.com/settings/tokens/new?scopes=repo,workflow&description=Shortlisted";

const FACTS = [
  { icon: Clock, text: "GitHub looks for jobs a little every hour, also when this computer is off." },
  { icon: SlidersHorizontal, text: "It follows the same search plan, goals and daily limits as this computer. Resumes for jobs you like are written every four hours." },
  { icon: ShieldCheck, text: "It's free. GitHub keeps a copy of Shortlisted's code. Your jobs, resume and AI key stay in your own database." },
];

interface Connected {
  targetRepo: string;
  repoUrl: string;
  forkCreated: boolean;
  /** GitHub is already looking for jobs. */
  workflowDispatched: boolean;
}

export interface GitHubConnectProps {
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
  onClose: () => void;
  /** GitHub looks for jobs from now on. The dialog stays open to say so. */
  onConnected?: () => void;
}

/** Connects the user's copy of Shortlisted on GitHub: with an access token, or by hand. */
export function GitHubConnect({ supabaseUrl, supabaseServiceRoleKey, onClose, onConnected }: GitHubConnectProps) {
  const [byHand, setByHand] = useState(false);
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState<Connected | null>(null);

  const post = async (url: string, body: object) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || "That didn't work. Try again.");
    return data;
  };

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    attempt(async () => {
      setConnected(await post("/api/setup/github", { token: token.trim(), supabaseUrl, supabaseServiceRoleKey }));
      onConnected?.();
    });
  const finishByHand = () =>
    attempt(async () => {
      await post("/api/system/local-schedule", { action: "set-mode", mode: "github" });
      onConnected?.();
      onClose();
    });

  if (connected) {
    return (
      <>
        <AppDialogBody>
          <div className="space-y-3 text-sm text-foreground-secondary" role="status">
            <p className="flex items-center gap-2 text-base font-semibold text-foreground">
              <CheckCircle2 className="size-5 text-success" aria-hidden /> GitHub is connected
            </p>
            <p>
              {connected.forkCreated ? "Your copy of Shortlisted is " : "Shortlisted uses your copy "}
              <span className="font-semibold text-foreground">{connected.targetRepo}</span>.{" "}
              {connected.workflowDispatched ? "It is looking for jobs now, and then every hour." : "It looks for jobs every hour from now on."}
            </p>
            <a href={`${connected.repoUrl}/actions`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
              See it on GitHub <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
        </AppDialogBody>
        <AppDialogFooter>
          <button type="button" onClick={onClose} className={setupPrimaryButton}>
            Done
          </button>
        </AppDialogFooter>
      </>
    );
  }

  return (
    <>
      <AppDialogBody className="space-y-5">
        <ul className="space-y-2.5">
          {FACTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-2.5 text-sm text-foreground-secondary">
              <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {text}
            </li>
          ))}
        </ul>

        {byHand ? (
          <ByHand supabaseUrl={supabaseUrl} supabaseServiceRoleKey={supabaseServiceRoleKey} />
        ) : (
          <div className="space-y-2">
            <label htmlFor="github-token" className={setupFieldLabel}>
              GitHub access token
            </label>
            <p className="text-sm text-muted-foreground">
              <a href={TOKEN_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                Create one on GitHub <ExternalLink className="size-3.5" aria-hidden />
              </a>{" "}
              The right boxes are already ticked: press &quot;Generate token&quot; and paste it here. It is used once and not saved.
            </p>
            <div className="relative">
              <input
                id="github-token"
                type={showToken ? "text" : "password"}
                autoComplete="off"
                value={token}
                onChange={(e) => {
                  setToken(e.target.value);
                  setError(null);
                }}
                onKeyDown={(e) => e.key === "Enter" && token.trim() && !busy && void connect()}
                placeholder="ghp_…"
                className="h-11 w-full rounded-xl border border-input bg-card pl-3.5 pr-11 font-mono text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/25"
              />
              <button
                type="button"
                onClick={() => setShowToken(!showToken)}
                aria-label={showToken ? "Hide token" : "Show token"}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {showToken ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-soft p-3 text-sm text-danger-soft-foreground">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => {
            setByHand(!byHand);
            setError(null);
          }}
          disabled={busy}
          className="text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline cursor-pointer"
        >
          {byHand ? "Connect with a token instead" : "Do it by hand instead"}
        </button>
      </AppDialogBody>
      <AppDialogFooter>
        <button type="button" onClick={onClose} className={setupGhostButton}>
          Cancel
        </button>
        <button type="button" onClick={byHand ? finishByHand : connect} disabled={busy || (!byHand && !token.trim())} className={setupPrimaryButton}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <GitFork className="size-4" aria-hidden />}
          {byHand ? "I've done this" : busy ? "Connecting…" : "Connect GitHub"}
        </button>
      </AppDialogFooter>
    </>
  );
}

/** The same steps for people who don't want to make a token. */
function ByHand({ supabaseUrl, supabaseServiceRoleKey }: Pick<GitHubConnectProps, "supabaseUrl" | "supabaseServiceRoleKey">) {
  const [upstream, setUpstream] = useState("anandanair/shortlisted");
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/setup/github")
      .then((res) => (res.ok ? res.json() : null))
      .then((info) => info?.upstreamOwner && setUpstream(`${info.upstreamOwner}/${info.upstreamRepo}`))
      .catch(() => {});
  }, []);

  const copy = async (name: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(name);
      setTimeout(() => setCopied(null), 2500);
    } catch {
      toast.error("Couldn't copy that.");
    }
  };

  const secrets = [
    { name: "SUPABASE_URL", value: supabaseUrl, where: "Your Supabase project's address" },
    { name: "SUPABASE_SERVICE_ROLE_KEY", value: supabaseServiceRoleKey, where: "Your Supabase project's secret (service role) key" },
  ];

  return (
    <ol className="list-decimal space-y-3 pl-5 text-sm text-foreground-secondary marker:font-semibold marker:text-foreground">
      <li>
        <a href={`https://github.com/${upstream}/fork`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
          Make your own copy (fork) on GitHub <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </li>
      <li>
        In your copy, open Settings → Secrets and variables → Actions, and add these two secrets. Both values are in Supabase, under Project Settings.
        <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
          {secrets.map(({ name, value, where }) => (
            <li key={name} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span className="min-w-0">
                <span className="block break-all font-mono text-xs font-semibold text-foreground">{name}</span>
                <span className="block text-xs text-muted-foreground">{where}</span>
              </span>
              {value && (
                <button type="button" onClick={() => void copy(name, value)} className={`${setupSecondaryButton} h-8 shrink-0 px-3 text-xs`}>
                  {copied === name ? <Check className="size-3.5 text-success" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                  {copied === name ? "Copied" : "Copy value"}
                </button>
              )}
            </li>
          ))}
        </ul>
      </li>
      <li>Open the Actions tab and turn on workflows. Then turn on &quot;Daily Job Scraper&quot; (it runs every hour), &quot;Resume Customization&quot;, &quot;Daily Job Manager&quot; and &quot;Sync Fork with Upstream&quot;.</li>
    </ol>
  );
}
