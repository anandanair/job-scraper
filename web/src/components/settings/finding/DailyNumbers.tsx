"use client";

import { FIRST_RUN_SITE_LABELS } from "@/lib/setup/firstRunProgress";
import type { PlanSourceId } from "@/lib/plan/types";
import { changeGoal, dailyGoals, goalKey, goalsLeft, GOOD_JOBS_PER_DAY } from "@/lib/queue/goals";
import { SettingsCard } from "../SettingsPrimitives";

const MOST_RESUMES = 12;

/** Good matches wanted from each site, and resumes written, a day. */
export default function DailyNumbers({
  sites,
  saved,
  resumes,
  onGoals,
  onResumes,
}: {
  sites: PlanSourceId[];
  saved: Record<string, number> | undefined;
  resumes: number;
  onGoals: (goals: Record<string, number>) => void;
  onResumes: (resumes: number) => void;
}) {
  const goals = dailyGoals(sites, saved);
  const left = goalsLeft(goals);
  const most = GOOD_JOBS_PER_DAY - (sites.length - 1);

  const change = (site: PlanSourceId, goal: number) =>
    onGoals(Object.fromEntries([...changeGoal(goals, site, goal)].map(([id, value]) => [goalKey(id), value])));

  return (
    <SettingsCard className="space-y-5 lg:col-span-7">
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-semibold text-foreground">Good matches wanted a day</h3>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {GOOD_JOBS_PER_DAY - left} of {GOOD_JOBS_PER_DAY}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground text-pretty">
          A goal, not a cap. After the goal, only the most promising jobs are opened. How many good matches there really are depends on your plan.
        </p>
      </div>

      {sites.length === 0 ? (
        <p className="text-xs text-muted-foreground">Switch on a job site in your search plan first.</p>
      ) : sites.length === 1 ? (
        <p className="text-xs text-foreground-secondary">
          {FIRST_RUN_SITE_LABELS[sites[0]]} is your only job site, so it gets all {GOOD_JOBS_PER_DAY}. You can switch on more in your search plan.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sites.map((site) => (
              <NumberSlider key={site} label={FIRST_RUN_SITE_LABELS[site]} value={goals.get(site)!} max={most} onChange={(goal) => change(site, goal)} />
            ))}
          </div>
          <p className="text-xs text-foreground-secondary" aria-live="polite">
            {left === 0 ? `All ${GOOD_JOBS_PER_DAY} are given out. To raise one site, lower another first.` : `${left} left to give out.`}
          </p>
        </div>
      )}

      <div className="border-t border-border pt-4">
        <NumberSlider
          label="Resumes written a day"
          hint="For jobs you mark as interested."
          value={resumes}
          max={MOST_RESUMES}
          onChange={onResumes}
        />
      </div>
    </SettingsCard>
  );
}

export function NumberSlider({ label, hint, value, max, onChange }: { label: string; hint?: string; value: number; max: number; onChange: (value: number) => void }) {
  return (
    <label className="block space-y-2 rounded-xl border border-border bg-muted/40 p-3.5">
      <span className="flex items-center justify-between gap-2 text-xs font-semibold">
        <span className="text-foreground">{label}</span>
        <span className="tabular-nums text-primary">{value}</span>
      </span>
      <input type="range" min={1} max={max} step={1} value={Math.min(value, max)} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-primary cursor-pointer" />
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}
