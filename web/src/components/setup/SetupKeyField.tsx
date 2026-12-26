"use client";

import { useState } from "react";
import { AlertCircle, ExternalLink, Eye, EyeOff, Key, Loader2 } from "lucide-react";
import { PROVIDER_DEFINITIONS } from "@/lib/setup/modelCatalog";
import type { LLMProvider } from "@/types";

/** Where to get an AI key, and the field for it. A pasted key is handed over right away, to be tested. */
export function SetupKeyField({
  provider,
  value,
  onChange,
  onPasted,
  testing,
  error,
  saved,
  optional = false,
}: {
  provider: LLMProvider;
  value: string;
  onChange: (key: string) => void;
  onPasted: (key: string) => void;
  testing: boolean;
  error: string | null;
  /** A key is already saved for this service. */
  saved: boolean;
  /** Servers on this computer need no key. */
  optional?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const service = PROVIDER_DEFINITIONS[provider];

  return (
    <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-xs">
      <label htmlFor="setup-ai-key" className="block text-sm font-semibold text-foreground">
        {service.keyName}
        {optional && <span className="ml-1.5 text-xs font-medium text-muted-foreground">(not needed on this computer)</span>}
      </label>

      {!saved && service.keySteps.length > 0 && (
        <ol className="mb-3 mt-3 space-y-2">
          {service.keySteps.map((text, i) => (
            <li key={text} className="flex items-start gap-2.5 text-sm text-foreground-secondary">
              <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-primary-soft-foreground">
                {i + 1}
              </span>
              <span>
                {text}
                {i === 0 && service.keyUrl && (
                  <a
                    href={service.keyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-1.5 inline-flex items-center gap-1 font-semibold text-primary hover:text-primary-soft-foreground"
                  >
                    Open {service.shortName}
                    <ExternalLink className="size-3" aria-hidden />
                  </a>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}

      <div className="relative mt-2">
        <Key className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
        <input
          id="setup-ai-key"
          type={shown ? "text" : "password"}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text").trim();
            if (pasted.length < 20 || /\s/.test(pasted)) return;
            e.preventDefault();
            onChange(pasted);
            onPasted(pasted);
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "setup-ai-key-error" : undefined}
          placeholder={saved ? "Saved. Paste a new key to change it." : optional ? "Leave blank" : service.keyPlaceholder}
          className="block w-full rounded-lg border border-border-strong bg-muted py-2.5 pl-10 pr-10 font-mono text-sm text-foreground focus:border-primary focus:bg-card focus:ring-2 focus:ring-primary"
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={shown ? "Hide the key" : "Show the key"}
          className="absolute inset-y-0 right-0 flex items-center pr-3 text-subtle-foreground hover:text-muted-foreground"
        >
          {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>

      {testing ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Testing your key…
        </p>
      ) : (
        error && (
          <p id="setup-ai-key-error" className="mt-2 flex items-start gap-1.5 text-xs text-danger" role="alert">
            <AlertCircle className="mt-px size-3.5 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        )
      )}
    </div>
  );
}
