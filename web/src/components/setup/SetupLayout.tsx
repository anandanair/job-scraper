"use client";

import React from "react";
import Image from "next/image";
import { Check, Cpu, Database, FileText, Rocket, Search, ShieldCheck } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import { SETUP_STEP_COUNT, type SetupStep } from "@/lib/setup/setupSteps";

/* ------------------------------------------------------------------ */
/* Shared button + surface styles for setup                            */
/* ------------------------------------------------------------------ */

export const setupPrimaryButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-md shadow-primary/25 transition-all hover:bg-primary/90 hover:shadow-lg hover:shadow-primary/30 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 cursor-pointer";

export const setupSecondaryButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50 cursor-pointer";

export const setupGhostButton =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50 cursor-pointer";

/** Calm card used for groups inside a step. */
export const setupCard = "rounded-2xl border border-border/70 bg-card p-5 shadow-xs";

/** Label above a group of fields. */
export const setupFieldLabel = "text-sm font-semibold text-foreground";

/* ------------------------------------------------------------------ */
/* Step metadata                                                       */
/* ------------------------------------------------------------------ */

type IconType = React.ComponentType<{ className?: string }>;

export const SETUP_STEPS: { step: SetupStep; title: string; hint: string; icon: IconType }[] = [
  { step: 1, title: "Your data", hint: "Where your jobs and resume are kept", icon: Database },
  { step: 2, title: "AI", hint: "Scores jobs and tailors resumes", icon: Cpu },
  { step: 3, title: "Resume", hint: "So we know what you're great at", icon: FileText },
  { step: 4, title: "What to look for", hint: "Job titles, place and schedule", icon: Search },
];

/* ------------------------------------------------------------------ */
/* Sidebar (desktop) + compact header (phones)                          */
/* ------------------------------------------------------------------ */

interface ProgressProps {
  currentStep: SetupStep;
  /** True once setup is saved and the first run is going. */
  finishing: boolean;
  maxAccessibleStep: SetupStep;
  onStepClick: (step: SetupStep) => void;
}

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <Image
        src="/logo-mark.png"
        alt=""
        width={36}
        height={36}
        priority
        unoptimized
        className="size-9"
      />
      <span className="text-lg font-bold tracking-tight text-foreground">Shortlisted</span>
    </div>
  );
}

export function SetupSidebar({ currentStep, finishing, maxAccessibleStep, onStepClick }: ProgressProps) {
  const items = [
    ...SETUP_STEPS,
    { step: 5 as const, title: "Your first jobs", hint: "We find and score them for you", icon: Rocket },
  ];

  return (
    <aside className="relative hidden w-[340px] shrink-0 flex-col overflow-hidden rounded-3xl border border-hero-primary-border bg-linear-to-b from-hero-primary-start via-hero-primary-mid to-hero-primary-end p-7 lg:flex xl:w-[380px]">
      {/* soft light blobs */}
      <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-primary/15 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-32 -left-20 size-80 rounded-full bg-primary/10 blur-3xl" aria-hidden />

      <div className="relative flex items-center justify-between">
        <Logo />
        <ThemeToggle />
      </div>

      <div className="relative mt-10">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-foreground">
          {finishing ? "Almost there." : "Let's find your next job."}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-foreground-secondary">
          {finishing
            ? "Your setup is saved. We're looking for your first jobs now."
            : "Setup takes about five minutes. Then Shortlisted finds jobs every day and scores each one against your resume."}
        </p>
      </div>

      <ol className="relative mt-10 flex-1 space-y-1">
        {items.map((item, idx) => {
          const isRun = item.step === 5;
          const done = finishing ? !isRun : item.step < currentStep;
          const active = finishing ? isRun : item.step === currentStep;
          const clickable = !finishing && !isRun && item.step <= maxAccessibleStep && !active;
          const Icon = item.icon;
          const last = idx === items.length - 1;
          return (
            <li key={item.step} className="relative">
              {/* Connector: runs from under this icon to the top of the next one (icon center = 8px padding + 20px). */}
              {!last && (
                <span
                  className={`absolute left-[27px] top-[50px] -bottom-2.5 w-0.5 rounded-full transition-colors ${
                    done ? "bg-primary" : "bg-border"
                  }`}
                  aria-hidden
                />
              )}
              <button
                type="button"
                disabled={!clickable}
                onClick={() => !isRun && onStepClick(item.step as SetupStep)}
                aria-current={active ? "step" : undefined}
                className={`group flex w-full items-start gap-3.5 rounded-2xl p-2 text-left transition-colors ${
                  clickable ? "cursor-pointer hover:bg-card/60" : "cursor-default"
                } ${active ? "bg-card/80 shadow-sm ring-1 ring-border/60" : ""}`}
              >
                <span
                  className={`flex size-10 shrink-0 items-center justify-center rounded-xl transition-all ${
                    done
                      ? "bg-primary text-primary-foreground"
                      : active
                      ? "bg-primary-soft text-primary ring-2 ring-primary/40"
                      : "bg-card text-subtle-foreground ring-1 ring-border"
                  }`}
                >
                  {done ? <Check className="size-5" strokeWidth={2.5} /> : <Icon className="size-[18px]" />}
                </span>
                <span className="min-w-0 pt-0.5">
                  <span
                    className={`block text-sm font-semibold ${
                      active || done ? "text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {item.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">{item.hint}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <p className="relative mt-6 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-px size-4 shrink-0 text-primary" />
        Your jobs, resume and keys stay in your own accounts. Change anything later in Settings.
      </p>
    </aside>
  );
}

export function SetupMobileHeader({ currentStep, finishing }: Pick<ProgressProps, "currentStep" | "finishing">) {
  const progress = finishing ? 100 : ((currentStep - 1) / SETUP_STEP_COUNT) * 100 + 100 / SETUP_STEP_COUNT / 2;
  return (
    <div className="shrink-0 space-y-3 px-1 pb-1 lg:hidden">
      <div className="flex items-center justify-between">
        <Logo />
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground">
            {finishing ? "Finishing up" : `Step ${currentStep} of ${SETUP_STEP_COUNT}`}
          </span>
          <ThemeToggle />
        </div>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step layout: fixed header, scrolling body, fixed footer              */
/* ------------------------------------------------------------------ */

interface SetupStepLayoutProps {
  /** Small line above the title, e.g. "Step 2 of 4". Omit to hide. */
  eyebrow?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Right side of the header (e.g. a status pill). */
  headerAside?: React.ReactNode;
  /** Fixed action bar at the bottom. */
  footer?: React.ReactNode;
  /** Centers short content vertically (first-run, empty states). */
  centered?: boolean;
  /** Max width of the body content. */
  width?: "md" | "lg" | "xl";
  children: React.ReactNode;
}

const WIDTHS = { md: "max-w-2xl", lg: "max-w-3xl", xl: "max-w-5xl" } as const;

export function SetupStepLayout({
  eyebrow,
  title,
  description,
  headerAside,
  footer,
  centered = false,
  width = "lg",
  children,
}: SetupStepLayoutProps) {
  return (
    <div className="flex h-full min-h-0 flex-col animate-card-enter">
      <header className="shrink-0 px-5 pb-5 pt-6 sm:px-10 sm:pt-9">
        <div className={`mx-auto flex items-start justify-between gap-4 ${WIDTHS[width]}`}>
          <div className="min-w-0">
            {eyebrow && <p className="text-xs font-semibold text-primary">{eyebrow}</p>}
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-[28px]">{title}</h2>
            {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          {headerAside && <div className="shrink-0">{headerAside}</div>}
        </div>
      </header>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8 sm:px-10">
        <div className={`mx-auto ${WIDTHS[width]} ${centered ? "flex min-h-full flex-col justify-center" : ""}`}>
          {children}
        </div>
      </div>

      {footer && (
        <footer className="shrink-0 border-t border-border/70 bg-muted/30 px-5 py-3.5 sm:px-10">
          <div className={`mx-auto flex flex-wrap items-center gap-2 ${WIDTHS[width]}`}>{footer}</div>
        </footer>
      )}
    </div>
  );
}

export function stepEyebrow(step: SetupStep): string {
  return `Step ${step} of ${SETUP_STEP_COUNT}`;
}
