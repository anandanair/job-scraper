import { Ban, CircleHelp } from "lucide-react";
import type { Job, JobLimitCheck } from "@/types";

/** The plan's limits this job breaks. */
export const brokenLimits = (job: Pick<Job, "score_breakdown">): JobLimitCheck[] =>
  job.score_breakdown?.limits?.filter((l) => l.status === "broken") ?? [];

function Limits({ limits }: { limits: JobLimitCheck[] }) {
  return (
    <ul className="space-y-1.5">
      {limits.map((l) => (
        <li key={l.limit} className="break-words">
          <span className="font-medium text-foreground">{l.limit}</span>
          {l.quote && <span className="block text-foreground-secondary">The post says: “{l.quote}”</span>}
        </li>
      ))}
    </ul>
  );
}

/** Limits from the search plan that this job breaks, with the line that shows it, or may break. */
export default function LimitNotes({ job, large = false, className = "" }: { job: Job; large?: boolean; className?: string }) {
  const broken = brokenLimits(job);
  const unclear = job.score_breakdown?.limits?.filter((l) => l.status === "unclear") ?? [];
  // Without a line from the post it isn't certain yet.
  const sure = broken.every((l) => l.quote);
  if (broken.length === 0 && unclear.length === 0) return null;
  const box = large ? "rounded-2xl p-4 text-base leading-snug" : "rounded-xl p-3 text-[11px] leading-relaxed";
  const title = `mb-1.5 flex items-center gap-1.5 font-semibold ${large ? "text-sm" : "text-[11px]"}`;
  const icon = large ? "size-4" : "size-3.5";

  return (
    <div className={`space-y-2 ${className}`}>
      {broken.length > 0 && (
        <section className={`${box} bg-danger-soft/60`}>
          <h3 className={`${title} text-danger-soft-foreground`}>
            <Ban className={`${icon} text-danger`} aria-hidden /> {sure ? "Breaks" : "May break"}{" "}
            {broken.length === 1 ? "a limit" : `${broken.length} limits`}
          </h3>
          <Limits limits={broken} />
        </section>
      )}
      {unclear.length > 0 && (
        <section className={`${box} bg-muted/60`}>
          <h3 className={`${title} text-foreground-secondary`}>
            <CircleHelp className={`${icon} text-muted-foreground`} aria-hidden /> Ask about this
          </h3>
          <Limits limits={unclear} />
        </section>
      )}
    </div>
  );
}
