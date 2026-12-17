"use client";

import React from "react";
import { Database, Cpu, Briefcase, Target, Sparkles, Bot, CheckCircle2 } from "lucide-react";

interface SetupStepperProps {
  currentStep: 1 | 2 | 3 | 4 | 5 | 6;
  onStepClick?: (step: 1 | 2 | 3 | 4 | 5 | 6) => void;
  maxAccessibleStep?: 1 | 2 | 3 | 4 | 5 | 6;
}

export function SetupStepper({
  currentStep,
  onStepClick,
  maxAccessibleStep = 1,
}: SetupStepperProps) {
  const isStepClickable = (step: 1 | 2 | 3 | 4 | 5 | 6) => {
    if (!onStepClick) return false;
    return step <= maxAccessibleStep;
  };

  const getProgressWidth = () => {
    switch (currentStep) {
      case 1:
        return "0%";
      case 2:
        return "20%";
      case 3:
        return "40%";
      case 4:
        return "60%";
      case 5:
        return "80%";
      case 6:
        return "100%";
      default:
        return "0%";
    }
  };

  return (
    <div className="mb-8">
      <div className="flex items-center justify-between relative max-w-3xl mx-auto px-4">
        <div className="absolute left-6 right-6 top-1/2 -translate-y-1/2 h-1 bg-border z-0" />
        <div
          className="absolute left-6 top-1/2 -translate-y-1/2 h-1 bg-primary transition-all duration-500 z-0"
          style={{ width: `calc(${getProgressWidth()} * 0.88)` }}
        />

        {/* Step 1 */}
        <div className="relative z-10 flex flex-col items-center">
          <button
            type="button"
            disabled={!isStepClickable(1)}
            onClick={() => onStepClick && onStepClick(1)}
            className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300 ${
              isStepClickable(1) ? "cursor-pointer hover:scale-105" : "cursor-default"
            } ${
              currentStep > 1
                ? "bg-success text-success-foreground shadow-md shadow-success"
                : currentStep === 1
                ? "bg-primary text-primary-foreground ring-4 ring-primary-border shadow-md shadow-primary"
                : "bg-card border-2 border-border-strong text-muted-foreground"
            }`}
          >
            {currentStep > 1 ? <CheckCircle2 className="w-5 h-5" /> : <Database className="w-4 h-4" />}
          </button>
          <span className={`text-[11px] font-semibold mt-2 ${currentStep === 1 ? "text-primary font-bold" : "text-muted-foreground"}`}>
            1. Database
          </span>
        </div>

        {/* Step 2 */}
        <div className="relative z-10 flex flex-col items-center">
          <button
            type="button"
            disabled={!isStepClickable(2)}
            onClick={() => onStepClick && onStepClick(2)}
            className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300 ${
              isStepClickable(2) ? "cursor-pointer hover:scale-105" : "cursor-default"
            } ${
              currentStep > 2
                ? "bg-success text-success-foreground shadow-md shadow-success"
                : currentStep === 2
                ? "bg-primary text-primary-foreground ring-4 ring-primary-border shadow-md shadow-primary"
                : "bg-card border-2 border-border-strong text-muted-foreground"
            }`}
          >
            {currentStep > 2 ? <CheckCircle2 className="w-5 h-5" /> : <Cpu className="w-4 h-4" />}
          </button>
          <span className={`text-[11px] font-semibold mt-2 ${currentStep === 2 ? "text-primary font-bold" : "text-muted-foreground"}`}>
            2. AI Engine
          </span>
        </div>

        {/* Step 3 */}
        <div className="relative z-10 flex flex-col items-center">
          <button
            type="button"
            disabled={!isStepClickable(3)}
            onClick={() => onStepClick && onStepClick(3)}
            className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300 ${
              isStepClickable(3) ? "cursor-pointer hover:scale-105" : "cursor-default"
            } ${
              currentStep > 3
                ? "bg-success text-success-foreground shadow-md shadow-success"
                : currentStep === 3
                ? "bg-primary text-primary-foreground ring-4 ring-primary-border shadow-md shadow-primary"
                : "bg-card border-2 border-border-strong text-muted-foreground"
            }`}
          >
            {currentStep > 3 ? <CheckCircle2 className="w-5 h-5" /> : <Briefcase className="w-4 h-4" />}
          </button>
          <span className={`text-[11px] font-semibold mt-2 ${currentStep === 3 ? "text-primary font-bold" : "text-muted-foreground"}`}>
            3. Preferences
          </span>
        </div>

        {/* Step 4: Search Strategy */}
        <div className="relative z-10 flex flex-col items-center">
          <button
            type="button"
            disabled={!isStepClickable(4)}
            onClick={() => onStepClick && onStepClick(4)}
            className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300 ${
              isStepClickable(4) ? "cursor-pointer hover:scale-105" : "cursor-default"
            } ${
              currentStep > 4
                ? "bg-success text-success-foreground shadow-md shadow-success"
                : currentStep === 4
                ? "bg-primary text-primary-foreground ring-4 ring-primary-border shadow-md shadow-primary"
                : "bg-card border-2 border-border-strong text-muted-foreground"
            }`}
          >
            {currentStep > 4 ? <CheckCircle2 className="w-5 h-5" /> : <Target className="w-4 h-4" />}
          </button>
          <span className={`text-[11px] font-semibold mt-2 ${currentStep === 4 ? "text-primary font-bold" : "text-muted-foreground"}`}>
            4. Strategy
          </span>
        </div>

        {/* Step 5: Resume Studio */}
        <div className="relative z-10 flex flex-col items-center">
          <button
            type="button"
            disabled={!isStepClickable(5)}
            onClick={() => onStepClick && onStepClick(5)}
            className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300 ${
              isStepClickable(5) ? "cursor-pointer hover:scale-105" : "cursor-default"
            } ${
              currentStep > 5
                ? "bg-success text-success-foreground shadow-md shadow-success"
                : currentStep === 5
                ? "bg-primary text-primary-foreground ring-4 ring-primary-border shadow-md shadow-primary"
                : "bg-card border-2 border-border-strong text-muted-foreground"
            }`}
          >
            {currentStep > 5 ? <CheckCircle2 className="w-5 h-5" /> : <Sparkles className="w-4 h-4" />}
          </button>
          <span className={`text-[11px] font-semibold mt-2 ${currentStep === 5 ? "text-primary font-bold" : "text-muted-foreground"}`}>
            5. Resume Studio
          </span>
        </div>

        {/* Step 6: Automation */}
        <div className="relative z-10 flex flex-col items-center">
          <button
            type="button"
            disabled={!isStepClickable(6)}
            onClick={() => onStepClick && onStepClick(6)}
            className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300 ${
              isStepClickable(6) ? "cursor-pointer hover:scale-105" : "cursor-default"
            } ${
              currentStep === 6
                ? "bg-primary text-primary-foreground ring-4 ring-primary-border shadow-md shadow-primary"
                : "bg-card border-2 border-border-strong text-muted-foreground"
            }`}
          >
            <Bot className="w-4 h-4" />
          </button>
          <span className={`text-[11px] font-semibold mt-2 ${currentStep === 6 ? "text-primary font-bold" : "text-muted-foreground"}`}>
            6. Automation
          </span>
        </div>
      </div>
    </div>
  );
}
