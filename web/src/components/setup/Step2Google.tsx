"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { AppSettings } from "@/types";
import { SetupKeyField } from "./SetupKeyField";
import { SetupStepLayout, setupGhostButton, setupPrimaryButton, stepEyebrow } from "./SetupLayout";

async function post(url: string, body: object) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) throw new Error(data?.error || "Something went wrong. Try again.");
  return data;
}

/** First half of the AI step: a free Google key, for the AI that sorts every job. */
export function Step2Google({
  connected,
  onBack,
  onNext,
}: {
  connected: boolean;
  onBack: () => void;
  /** Goes on with the settings as they are saved now, or without when nothing changed. */
  onNext: (saved?: AppSettings) => void;
}) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<"key" | "skip" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const connect = async (typed: string) => {
    if (busy || !typed.trim()) return;
    setBusy("key");
    setError(null);
    try {
      await post("/api/settings/test-sorter", { provider: "google", apiKey: typed.trim() });
      const { settings } = await post("/api/settings", { sorter_api_key: typed.trim(), sorter_provider: "google" });
      toast.success("Google is connected");
      onNext(settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That key didn't work. Check it and try again.");
      setBusy(null);
    }
  };

  const skip = async () => {
    setBusy("skip");
    setError(null);
    try {
      onNext((await post("/api/settings", { sorter_provider: "main" })).settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save that. Try again.");
      setBusy(null);
    }
  };

  return (
    <SetupStepLayout
      eyebrow={stepEyebrow(2)}
      title="Connect Google AI"
      description="Shortlisted compares every new job with your resume and plan. Google has a small, fast AI for that, and it's free."
      width="md"
      headerAside={
        connected ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-3 py-1 text-xs font-semibold text-success-soft-foreground">
            <CheckCircle2 className="size-3.5 text-success" aria-hidden /> Connected
          </span>
        ) : undefined
      }
      footer={
        <>
          <button type="button" onClick={onBack} disabled={busy !== null} className={setupGhostButton}>
            <ArrowLeft className="size-4" /> Back
          </button>
          {connected && !key.trim() ? (
            <button type="button" onClick={() => onNext()} disabled={busy !== null} className={`${setupPrimaryButton} ml-auto`}>
              Continue <ArrowRight className="size-4" />
            </button>
          ) : (
            <button type="button" onClick={() => void connect(key)} disabled={busy !== null || !key.trim()} className={`${setupPrimaryButton} ml-auto`}>
              {busy === "key" ? <Loader2 className="size-4 animate-spin" /> : null}
              {busy === "key" ? "Testing your key…" : "Test my key and continue"}
              {busy !== "key" && <ArrowRight className="size-4" />}
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <SetupKeyField
          provider="gemini"
          value={key}
          onChange={(value) => {
            setKey(value);
            setError(null);
          }}
          onPasted={(value) => void connect(value)}
          testing={busy === "key"}
          error={error}
          saved={connected}
        />
        <p className="text-xs text-muted-foreground text-pretty">
          Google may use what is sent on the free plan to improve its products. Your name, email, phone number and address are never sent.
        </p>
        <p className="text-sm text-muted-foreground">
          Don&apos;t want to use Google?{" "}
          <button
            type="button"
            onClick={() => void skip()}
            disabled={busy !== null}
            className="font-semibold text-primary hover:text-primary-soft-foreground disabled:opacity-50 cursor-pointer"
          >
            Sort with my main AI instead
          </button>
          . It&apos;s slower and uses more of that AI&apos;s limit.
        </p>
      </div>
    </SetupStepLayout>
  );
}
