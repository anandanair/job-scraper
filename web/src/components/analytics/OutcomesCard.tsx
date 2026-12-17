import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { APPLIED_STATUSES, APPLIED_STATUS_META, type AppliedStatus } from "@/lib/applied-status";
import type { ProgressFunnel } from "@/lib/analytics";
import { card, cardHint, cardTitle, pillLink, sectionLabel } from "./ui";

interface OutcomesCardProps {
  byStatus: Record<AppliedStatus, number>;
  funnel: ProgressFunnel;
}

/** Where applications stand now (stacked bar) and how far they got (step funnel). */
export default function OutcomesCard({ byStatus, funnel }: OutcomesCardProps) {
  const total = APPLIED_STATUSES.reduce((n, s) => n + byStatus[s], 0);
  const present = APPLIED_STATUSES.filter((s) => byStatus[s] > 0);

  const steps = [
    { label: "Applied", value: funnel.applied, hint: "Every application you sent" },
    { label: "Heard back", value: funnel.heardBack, hint: "Got any reply, even a no" },
    { label: "Interviewed", value: funnel.interviewed, hint: "Had at least one call or round" },
    { label: "Final round", value: funnel.finalRound, hint: "Made it to the last round" },
    { label: "Offer", value: funnel.offer, hint: "Got an offer" },
  ];
  const rate = (n: number) => (funnel.applied > 0 ? Math.round((n / funnel.applied) * 100) : 0);

  return (
    <section className={`${card} flex h-full flex-col p-5`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className={cardTitle}>How your applications are going</h2>
          <p className={`${cardHint} mt-0.5`}>Where they stand now and how far they got</p>
        </div>
        <Link href="/jobs/applied" className={pillLink}>
          Open Applied <ArrowRight className="size-3.5" />
        </Link>
      </div>

      {total === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-10 text-center">
          <p className="text-sm font-semibold text-foreground">Nothing to show yet</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Apply to your first job and you&apos;ll see how each one is going here.
          </p>
        </div>
      ) : (
        <div className="grid flex-1 gap-6 md:grid-cols-2">
          {/* Right now */}
          <div>
            <p className={`${sectionLabel} mb-2`}>Right now</p>
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
              {present.map((s) => (
                <div
                  key={s}
                  className={`${APPLIED_STATUS_META[s].barClass} h-full first:rounded-l-full last:rounded-r-full`}
                  style={{ width: `${(byStatus[s] / total) * 100}%`, minWidth: 6 }}
                  title={`${APPLIED_STATUS_META[s].label}: ${byStatus[s]}`}
                />
              ))}
            </div>
            <ul className="mt-3 space-y-0.5">
              {APPLIED_STATUSES.map((s) => {
                const meta = APPLIED_STATUS_META[s];
                const n = byStatus[s];
                return (
                  <li key={s}>
                    <Link
                      href={meta.closed ? "/jobs/applied?view=closed" : `/jobs/applied?view=${s}`}
                      className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted ${
                        n === 0 ? "opacity-50" : ""
                      }`}
                    >
                      <span className={`size-2.5 shrink-0 rounded-full ${meta.dotClass}`} />
                      <span className="font-medium text-foreground-secondary">{meta.label}</span>
                      <span className="hidden truncate text-xs text-subtle-foreground xl:inline">
                        {meta.description}
                      </span>
                      <span className="ml-auto font-bold tabular-nums text-foreground">{n}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* How far they got */}
          <div>
            <p className={`${sectionLabel} mb-2`}>How far they got</p>
            <ol className="space-y-2.5">
              {steps.map((step, i) => {
                const pct = rate(step.value);
                return (
                  <li key={step.label} title={step.hint}>
                    <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium text-foreground-secondary">{step.label}</span>
                      <span className="tabular-nums">
                        <span className="font-bold text-foreground">{step.value}</span>
                        {i > 0 && (
                          <span className="ml-1.5 text-xs text-muted-foreground">{pct}%</span>
                        )}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-raised">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-700"
                        style={{
                          width: `${Math.max(pct, step.value > 0 ? 3 : 0)}%`,
                          opacity: 1 - i * 0.14,
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className={`${cardHint} mt-3`}>
              Percentages are out of every application you sent.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
