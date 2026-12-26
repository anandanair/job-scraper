import { Check, Minus, X } from "lucide-react";
import type { Job, JobLikeCheck } from "@/types";

const STATUS: Record<JobLikeCheck["status"], { icon: typeof Check; className: string; label: string }> = {
  yes: { icon: Check, className: "text-success", label: "Yes" },
  no: { icon: X, className: "text-danger", label: "No" },
  unknown: { icon: Minus, className: "text-subtle-foreground", label: "Not mentioned" },
};
const ORDER: JobLikeCheck["status"][] = ["yes", "no", "unknown"];

/** What the user would like, checked against this job: what it has, lacks and doesn't mention. */
export default function LikeNotes({ job, large = false, className = "" }: { job: Job; large?: boolean; className?: string }) {
  const likes = job.score_breakdown?.likes ?? [];
  if (likes.length === 0) return null;
  const text = large ? "text-base leading-snug" : "text-[11px] leading-relaxed";
  const groups = (["important", "nice"] as const)
    .map((weight) => ({
      weight,
      items: ORDER.flatMap((status) => likes.filter((l) => l.weight === weight && l.status === status)),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <section className={className}>
      <h3 className={`mb-1.5 font-semibold ${large ? "text-sm text-foreground" : "text-[11px] text-muted-foreground"}`}>What you&apos;d like</h3>
      <div className="space-y-2">
        {groups.map((g) => (
          <div key={g.weight}>
            <p className={`mb-1 text-subtle-foreground ${large ? "text-sm" : "text-[11px]"}`}>{g.weight === "important" ? "Important" : "Nice to have"}</p>
            <ul className="space-y-1">
              {g.items.map((l) => {
                const { icon: Icon, className: color, label } = STATUS[l.status];
                return (
                  <li key={l.like} className={`flex gap-2 break-words ${text}`}>
                    <Icon className={`mt-0.5 shrink-0 ${large ? "size-4" : "size-3.5"} ${color}`} aria-hidden />
                    <span className="min-w-0">
                      <span className="sr-only">{label}: </span>
                      <span className={l.status === "unknown" ? "text-muted-foreground" : "font-medium text-foreground"}>{l.like}</span>
                      {l.quote ? (
                        <span className="block text-foreground-secondary">
                          {l.source === "company" ? "About the company" : "The post says"}: “{l.quote}”
                        </span>
                      ) : (
                        l.status === "unknown" && (
                          <span className="text-subtle-foreground" aria-hidden>
                            {" "}
                            · not mentioned
                          </span>
                        )
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
