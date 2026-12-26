"use client";

import { useState } from "react";
import { ExternalLink, Key, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { PROVIDER_DEFINITIONS } from "@/lib/setup/modelCatalog";
import { canShareMainKey, hasOwnSorterKey, sorterInUse } from "@/lib/sorter/choice";
import type { AppSettings } from "@/types";
import { SettingsCard } from "./SettingsPrimitives";

const CHOICES = [
  { id: "google", title: "Google's fast sorter", text: "Free and quick. Leaves your main AI for resumes and letters." },
  { id: "main", title: "Your main AI", text: "One key for everything. Slower, and uses your main AI's limit or money." },
] as const;

/** Which AI compares jobs with the plan, and its key. */
export default function SorterSettings({
  settings,
  onChange,
}: {
  settings: AppSettings;
  onChange: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
}) {
  const [testing, setTesting] = useState(false);
  const using = sorterInUse(settings);
  const ownKey = hasOwnSorterKey(settings);
  const sharesMainKey = !ownKey && canShareMainKey(settings);
  // A key typed but not saved yet, here or for the main AI when it is shared.
  const typed = settings.sorter_api_key?.trim() || (sharesMainKey ? settings.llm_api_key?.trim() : undefined);

  const test = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/settings/test-sorter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: using, apiKey: using === "google" ? typed : undefined }),
      });
      const data = await res.json().catch(() => null);
      if (!data?.success) throw new Error(data?.error || "The test didn't work. Try again.");
      toast.success("It works", { description: typed ? "Save your changes to use this key." : undefined });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The test didn't work. Try again.");
    } finally {
      setTesting(false);
    }
  };

  return (
    <SettingsCard className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Sorting jobs</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Every job is compared with your resume and plan. That is a lot of small questions, so a small, fast AI can do it.
        </p>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Which AI sorts jobs">
        {CHOICES.map(({ id, title, text }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={using === id}
            onClick={() => onChange("sorter_provider", id)}
            className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
              using === id ? "border-primary bg-primary-soft/45 ring-1 ring-primary/20" : "border-border bg-card hover:bg-muted/60"
            }`}
          >
            <span className="block text-xs font-semibold text-foreground">{title}</span>
            <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{text}</span>
          </button>
        ))}
      </div>

      {using === "google" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="settings-sorter-key" className="text-xs font-semibold text-foreground">
              Google key for sorting{sharesMainKey && <span className="font-normal text-muted-foreground"> (optional)</span>}
            </label>
            <a
              href={PROVIDER_DEFINITIONS.gemini.keyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              Get a free key <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
          <div className="relative">
            <Key className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
            <input
              id="settings-sorter-key"
              type="password"
              autoComplete="off"
              value={settings.sorter_api_key || ""}
              onChange={(e) => onChange("sorter_api_key", e.target.value)}
              placeholder={
                settings.sorter_api_key_set && settings.sorter_api_key !== null
                  ? `Saved key ${settings.sorter_api_key_hint ?? ""} (leave blank to keep)`
                  : sharesMainKey
                    ? "Uses the Gemini key of your main AI"
                    : PROVIDER_DEFINITIONS.gemini.keyPlaceholder
              }
              className="w-full rounded-xl border border-input bg-muted/40 py-2.5 pl-9 pr-3 font-mono text-xs text-foreground placeholder:text-subtle-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring sm:text-sm"
            />
          </div>
          {!ownKey && !sharesMainKey && <p className="text-xs text-warning-soft-foreground">Add a key, or jobs can&apos;t be sorted.</p>}
          <p className="text-[11px] text-muted-foreground text-pretty">
            Google may use what is sent on the free plan to improve its products. Your name, email, phone number and address are never sent.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void test()}
          disabled={testing || (using === "google" && !ownKey && !sharesMainKey)}
          className="inline-flex items-center gap-2 rounded-xl border border-border-strong bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          {testing ? <RefreshCw className="size-4 animate-spin text-primary" aria-hidden /> : <ShieldCheck className="size-4 text-success" aria-hidden />}
          {testing ? "Testing…" : "Test sorting"}
        </button>
        {using === "google" && settings.sorter_api_key_set && settings.sorter_api_key !== null && (
          <button type="button" onClick={() => onChange("sorter_api_key", null)} className="text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline cursor-pointer">
            Remove the saved key
          </button>
        )}
      </div>
    </SettingsCard>
  );
}
