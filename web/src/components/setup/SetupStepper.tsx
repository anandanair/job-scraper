"use client";

import React from "react";
import { CheckCircle2, Cpu, Database, FileText, Search } from "lucide-react";
import type { SetupStep } from "@/lib/setup/setupSteps";

interface SetupStepperProps {
  currentStep: SetupStep;
  onStepClick?: (step: SetupStep) => void;
  maxAccessibleStep?: SetupStep;
}

const STEPS: { step: SetupStep; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { step: 1, label: "Database", icon: Database },
  { step: 2, label: "AI", icon: Cpu },
  { step: 3, label: "Resume", icon: FileText },
  { step: 4, label: "What to look for", icon: Search },
];

export function SetupStepper({ currentStep, onStepClick, maxAccessibleStep = 1 }: SetupStepperProps) {
  const progress = ((currentStep - 1) / (STEPS.length - 1)) * 100;

  return (
    <div className="mb-8">
      <div className="relative mx-auto flex max-w-2xl items-center justify-between px-4">
        <div className="absolute left-6 right-6 top-5 z-0 h-1 -translate-y-1/2 bg-border" />
        <div
          className="absolute left-6 top-5 z-0 h-1 -translate-y-1/2 bg-primary transition-all duration-500"
          style={{ width: `calc((100% - 3rem) * ${progress / 100})` }}
        />
        {STEPS.map(({ step, label, icon: Icon }) => {
          const clickable = Boolean(onStepClick) && step <= maxAccessibleStep;
          const done = currentStep > step;
          const active = currentStep === step;
          return (
            <div key={step} className="relative z-10 flex flex-col items-center">
              <button
                type="button"
                disabled={!clickable}
                onClick={() => onStepClick?.(step)}
                aria-current={active ? "step" : undefined}
                aria-label={`Step ${step}: ${label}`}
                className={`flex size-10 items-center justify-center rounded-full text-sm font-bold transition-all duration-300 ${
                  clickable ? "cursor-pointer hover:scale-105" : "cursor-default"
                } ${
                  done
                    ? "bg-success text-success-foreground shadow-md shadow-success"
                    : active
                    ? "bg-primary text-primary-foreground shadow-md shadow-primary ring-4 ring-primary-border"
                    : "border-2 border-border-strong bg-card text-muted-foreground"
                }`}
              >
                {done ? <CheckCircle2 className="size-5" /> : <Icon className="size-4" />}
              </button>
              <span
                className={`mt-2 text-[11px] font-semibold ${active ? "font-bold text-primary" : "text-muted-foreground"}`}
              >
                {step}. {label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
