import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { calculateMainAiCost, resolveModelCatalogEntry } from "@/lib/setup/modelCatalog";
import { sorterInUse } from "@/lib/sorter/choice";
import type { AppSettings } from "@/types";
import { SettingsCard, SettingsDisclosure } from "../SettingsPrimitives";

/** What the main AI costs a month, for what it does now. */
export default function CostCard({ settings, sites, resumes }: { settings: AppSettings; sites: number; resumes: number }) {
  const model = resolveModelCatalogEntry(settings.llm_provider, settings.llm_model);
  const free = settings.llm_tier === "free" && model.supportsFreeTier;
  const sorts = sorterInUse(settings) === "main";
  const cost = calculateMainAiCost(model, settings.llm_tier, { resumesPerDay: resumes, sites, sorts });
  const rows = [
    { label: "Explaining jobs you open", calls: cost.explainingCalls },
    { label: "Writing resumes", calls: cost.tailoringCalls },
    ...(sorts ? [{ label: "Sorting jobs", calls: cost.sortingCalls }] : []),
  ];

  return (
    <SettingsCard className="space-y-4 lg:col-span-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">What your main AI may cost</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {model.name} · {cost.isCustomPricing ? "your provider's price" : free ? "free plan" : "pay for what you use"}
          </p>
        </div>
        <span className="text-right text-lg font-bold tabular-nums text-primary">{cost.formattedCost}</span>
      </div>

      <div className="space-y-2">
        <p className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">Requests a day</span>
          <span className="font-semibold tabular-nums text-foreground">
            about {cost.dailyCalls}
            {cost.rpdCap ? ` of ${cost.rpdCap} free ones` : ""}
          </span>
        </p>
        {cost.rpdCap && (
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className={`h-full transition-all duration-300 ${cost.isOverRpdQuota ? "bg-danger" : cost.isBufferLow ? "bg-warning" : "bg-success"}`}
              style={{ width: `${Math.min(100, cost.rpdUsagePercent)}%` }}
            />
          </div>
        )}
      </div>

      {cost.isOverRpdQuota || cost.isBufferLow ? (
        <p
          className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
            cost.isOverRpdQuota ? "border-danger-border bg-danger-soft text-danger-soft-foreground" : "border-warning-border bg-warning-soft text-warning-soft-foreground"
          }`}
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {cost.isOverRpdQuota ? "More than the free plan allows in a day. " : "Close to what the free plan allows in a day. "}
            {sorts ? "Let Google's free sorter sort the jobs, in Settings → AI model." : "Write fewer resumes a day, or use a paid key."}
          </span>
        </p>
      ) : (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
          {cost.rpdCap ? "Fits the free plan, with room for letters and answers." : "Letters, answers and interview prep cost extra, only when you use them."}
        </p>
      )}

      <SettingsDisclosure label="How this is worked out">
        <dl className="space-y-2 text-xs text-muted-foreground">
          {rows.map(({ label, calls }) => (
            <div key={label} className="flex justify-between gap-3">
              <dt>{label}</dt>
              <dd className="tabular-nums text-foreground-secondary">{calls} requests a day</dd>
            </div>
          ))}
          <div className="flex justify-between gap-3">
            <dt>Text read and written a month</dt>
            <dd className="tabular-nums text-foreground-secondary">about {(cost.totalTokens / 1_000_000).toFixed(1)}M tokens</dd>
          </div>
          {!sorts && <p className="pt-1 text-[11px] text-subtle-foreground">Google&apos;s fast sorter sorts the jobs. That is free, so it isn&apos;t counted here.</p>}
        </dl>
      </SettingsDisclosure>
    </SettingsCard>
  );
}
