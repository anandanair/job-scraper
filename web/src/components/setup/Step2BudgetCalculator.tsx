"use client";

import React from "react";
import { DEFAULT_DAILY_JOBS, DEFAULT_DAILY_RESUMES } from "@/lib/setup/setupSteps";
import { Calculator, ShieldCheck, Zap, AlertTriangle, Info, AlertOctagon } from "lucide-react";
import {
  ModelDefinition,
  calculateMonthlyCost,
  resolveModelCatalogEntry,
} from "@/lib/setup/modelCatalog";

interface Step2BudgetCalculatorProps {
  model: ModelDefinition;
  tier: "free" | "paid";
  jobsPerDay: number;
  resumesPerDay: number;
  onChangeJobsPerDay: (jobs: number) => void;
  onChangeResumesPerDay: (resumes: number) => void;
}

export function Step2BudgetCalculator({
  model,
  tier,
  jobsPerDay,
  resumesPerDay,
  onChangeJobsPerDay,
  onChangeResumesPerDay,
}: Step2BudgetCalculatorProps) {
  const costCalc = calculateMonthlyCost(model, tier, jobsPerDay, resumesPerDay);
  const haikuDef = resolveModelCatalogEntry("anthropic", "claude-haiku-5-5");
  const glmFlashDef = resolveModelCatalogEntry("fireworks", "glm-5p3-flash");
  const haikuCost =
    (costCalc.monthlyInputTokens / 1e6) * haikuDef.paidInputCostPerM +
    (costCalc.monthlyOutputTokens / 1e6) * haikuDef.paidOutputCostPerM;
  const glmFlashCost =
    (costCalc.monthlyInputTokens / 1e6) * glmFlashDef.paidInputCostPerM +
    (costCalc.monthlyOutputTokens / 1e6) * glmFlashDef.paidOutputCostPerM;

  return (
    <div className="bg-gradient-to-br from-primary-soft/60 via-card to-muted rounded-2xl border border-primary-border/80 p-5 shadow-sm space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-primary-border/60">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-primary text-primary-foreground rounded-xl shadow-sm shadow-primary/30">
            <Calculator className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-foreground">
              How much AI you will use
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Live simulation for <span className="font-semibold text-foreground-secondary">{model.name}</span> (
              <span
                className={
                  costCalc.isCustomPricing
                    ? "text-foreground-secondary font-bold"
                    : tier === "free"
                    ? "text-success-soft-foreground font-bold"
                    : "text-primary-soft-foreground font-bold"
                }
              >
                {costCalc.isCustomPricing ? "Custom Model" : tier === "free" ? "Free Tier" : "Paid Tier"}
              </span>)
            </p>
          </div>
        </div>
      </div>

      {/* Sliders (Stable - Won't reset when models or tiers change) */}
      <div className="space-y-3.5">
        {/* Slider 1: Jobs Scored */}
        <div className="bg-card p-3.5 rounded-xl border border-border/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-foreground-secondary mb-1.5">
            <span>Jobs Scored / Day</span>
            <span className="font-bold text-primary font-mono bg-primary-soft px-2 py-0.5 rounded text-xs">
              {jobsPerDay} jobs/day
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={60}
            step={1}
            value={jobsPerDay}
            onChange={(e) => onChangeJobsPerDay(Number(e.target.value))}
            className="w-full accent-primary cursor-pointer h-1.5 bg-border rounded-lg"
          />
          <div className="flex justify-between text-[10px] text-subtle-foreground mt-1 font-mono">
            <span>1 job</span>
            <span>{DEFAULT_DAILY_JOBS} (suggested)</span>
            <span>60 jobs/day</span>
          </div>
        </div>

        {/* Slider 2: Resumes Tailored */}
        <div className="bg-card p-3.5 rounded-xl border border-border/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-foreground-secondary mb-1.5">
            <span>Resumes Tailored / Day</span>
            <span className="font-bold text-primary font-mono bg-primary-soft px-2 py-0.5 rounded text-xs">
              {resumesPerDay} resumes/day
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={10}
            step={1}
            value={resumesPerDay}
            onChange={(e) => onChangeResumesPerDay(Number(e.target.value))}
            className="w-full accent-primary cursor-pointer h-1.5 bg-border rounded-lg"
          />
          <div className="flex justify-between text-[10px] text-subtle-foreground mt-1 font-mono">
            <span>1 resume</span>
            <span>{DEFAULT_DAILY_RESUMES} (suggested)</span>
            <span>10 resumes/day</span>
          </div>
          <p className="text-[10px] text-subtle-foreground mt-1.5 leading-snug">
            💡 Each tailored resume uses <strong>3–4 AI requests</strong>: plan, write, score again, and sometimes one fix-up.
          </p>
        </div>
      </div>

      {/* Warnings & Buffer Status */}
      {costCalc.isOverRpdQuota ? (
        <div className="p-3 bg-danger-soft border border-danger-border text-danger-soft-foreground rounded-xl text-xs flex items-start gap-2">
          <AlertOctagon className="w-4 h-4 text-danger shrink-0 mt-0.5" />
          <p className="text-[11px] leading-snug">
            <strong>Daily Quota Exceeded ({costCalc.dailyCalls} / {costCalc.rpdCap} RPD)!</strong> Planned requests exceed the daily limit by {costCalc.dailyCalls - (costCalc.rpdCap || 0)} calls. Automated runs will encounter 429 quota exhaustion. Switch to the Paid Tier or lower daily jobs.
          </p>
        </div>
      ) : costCalc.isBufferLow ? (
        <div className="p-3 bg-warning-soft border border-warning-border text-warning-soft-foreground rounded-xl text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
          <p className="text-[11px] leading-snug">
            <strong>Close to your daily limit ({costCalc.bufferRemaining} {costCalc.bufferRemaining === 1 ? "request" : "requests"} left).</strong> Keep about a fifth of it free for retries, cover letters, answers and other things you do yourself.
          </p>
        </div>
      ) : costCalc.rpdCap !== null ? (
        <div className="p-2.5 bg-success-soft border border-success-border/80 text-success-soft-foreground rounded-xl text-[11px] flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-success shrink-0" />
            <span>{costCalc.bufferRemaining} requests a day left for retries and things you do yourself</span>
          </div>
          <span className="font-bold text-success-soft-foreground">🟢 Safe</span>
        </div>
      ) : null}

      {/* Metrics Cards */}
      <div className="space-y-2.5">
        {/* Estimated Monthly Cost */}
        <div className="p-3.5 bg-card rounded-xl border border-border/80 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-subtle-foreground block">
              Estimated Monthly Cost
            </span>
            <span
              className={`font-black font-mono mt-0.5 block ${
                costCalc.isCustomPricing
                  ? "text-sm text-foreground-secondary"
                  : tier === "free"
                  ? "text-xl text-success"
                  : "text-xl text-primary"
              }`}
            >
              {costCalc.formattedCost}
            </span>
          </div>
          <span className={`text-[10px] font-bold px-2 py-1 rounded-full border ${
            costCalc.isCustomPricing
              ? "bg-surface-raised text-foreground-secondary border-border"
              : tier === "free"
              ? "bg-success-soft text-success-soft-foreground border-success-border"
              : "bg-primary-soft text-primary-soft-foreground border-primary-border"
          }`}>
            {costCalc.isCustomPricing ? "Provider-Billed" : tier === "free" ? "Unbilled Free Tier" : "Pay-As-You-Go"}
          </span>
        </div>

        {/* Daily Quota Meter */}
        <div className="p-3 bg-card rounded-xl border border-border/80 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[10px] font-bold text-subtle-foreground">
              Daily Request Calculation
            </span>
            <span className="font-mono text-xs font-semibold text-foreground-secondary">
              {costCalc.rpdCap
                ? `${costCalc.dailyCalls} / ${costCalc.rpdCap} RPD (${costCalc.rpdUsagePercent}%)`
                : `${costCalc.dailyCalls} calls / day`}
            </span>
          </div>

          <div className="text-[11px] text-muted-foreground font-mono bg-muted p-2 rounded-lg border border-border flex flex-wrap items-center justify-between gap-1">
            <span>~{costCalc.triageCalls} triage + {costCalc.scoringCalls} scoring + {costCalc.tailoringCalls} tailoring</span>
            <span className="font-bold text-foreground-secondary">= ~{costCalc.dailyCalls} calls/day</span>
          </div>

          {costCalc.rpdCap && (
            <div className="w-full bg-surface-raised h-2 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  costCalc.rpdUsagePercent > 100
                    ? "bg-danger"
                    : costCalc.isBufferLow
                    ? "bg-warning"
                    : "bg-success"
                }`}
                style={{ width: `${Math.min(100, costCalc.rpdUsagePercent)}%` }}
              />
            </div>
          )}
        </div>

        {/* RPM Throttling Delay Recommendation */}
        <div className="p-3 bg-card rounded-xl border border-border/80">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="text-[10px] font-bold text-subtle-foreground">
              Recommended Delay Between Requests
            </span>
            <span className="font-mono text-xs font-bold text-primary">
              {costCalc.recommendedDelaySeconds} seconds
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground leading-snug">
            {costCalc.recommendedDelayNote}
          </p>
        </div>
      </div>

      {/* Side-by-Side Quick Comparison Chips */}
      <div className="pt-2 border-t border-primary-border/60">
        <span className="text-[10px] font-bold text-subtle-foreground block mb-2">
          Monthly Cost at {jobsPerDay} jobs + {resumesPerDay} resumes/day ({costCalc.dailyCalls} calls/day):
        </span>
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <div className="p-2 rounded-lg bg-success-soft border border-success-border/80">
            <span className="text-[10px] text-success-soft-foreground font-bold block">Gemini 3.8 Flash</span>
            <span className="font-mono font-extrabold text-success-soft-foreground">$0.00 / mo</span>
            <span className="text-[9px] text-success-soft-foreground block mt-0.5">20 RPD Free</span>
          </div>
          <div className="p-2 rounded-lg bg-success-soft border border-success-border/80">
            <span className="text-[10px] text-success-soft-foreground font-bold block">Gemini 3.5 Flash-Lite</span>
            <span className="font-mono font-extrabold text-success-soft-foreground">$0.00 / mo</span>
            <span className="text-[9px] text-success-soft-foreground block mt-0.5">500 RPD Free</span>
          </div>
          <div className="p-2 rounded-lg bg-blue-soft border border-blue-border/80">
            <span className="text-[10px] text-blue-soft-foreground font-bold block">Claude Haiku 5.5</span>
            <span className="font-mono font-extrabold text-blue-soft-foreground">
              ~${haikuCost.toFixed(2)}/mo
            </span>
            <span className="text-[9px] text-blue-soft-foreground block mt-0.5">Paid ($0.10/$0.50)</span>
          </div>
          <div className="p-2 rounded-lg bg-blue-soft border border-blue-border/80">
            <span className="text-[10px] text-blue-soft-foreground font-bold block">Fireworks GLM-5.3 Flash</span>
            <span className="font-mono font-extrabold text-blue-soft-foreground">
              ~${glmFlashCost.toFixed(2)}/mo
            </span>
            <span className="text-[9px] text-blue-soft-foreground block mt-0.5">Paid ($0.15/$0.60)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
