import { ArrowRight, Minus, Plus } from "lucide-react";
import { diffText, type PlanDiffItem, type PlanDiffSection } from "@/lib/plan/diff";

/** The brief with what came in highlighted and what went out crossed off. */
export function BriefDiff({ before, after }: { before: string; after: string }) {
  return (
    <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
      {diffText(before, after).map((part, i) =>
        part.kind === "same" ? (
          <span key={i}>{part.text}</span>
        ) : part.kind === "added" ? (
          <ins key={i} className="rounded bg-success-soft px-0.5 text-success-soft-foreground no-underline">
            {part.text}
          </ins>
        ) : (
          <del key={i} className="rounded px-0.5 text-muted-foreground line-through">
            {part.text}
          </del>
        )
      )}
    </p>
  );
}

const KINDS: Record<PlanDiffItem["kind"], { icon: typeof Plus; className: string; label: string }> = {
  added: { icon: Plus, className: "bg-success-soft text-success-soft-foreground", label: "New" },
  removed: { icon: Minus, className: "bg-danger-soft text-danger-soft-foreground", label: "Gone" },
  changed: { icon: ArrowRight, className: "bg-info-soft text-info-soft-foreground", label: "Changed" },
};

/** What differs in the details, grouped like the plan. */
export function DetailsDiff({ sections }: { sections: PlanDiffSection[] }) {
  return (
    <dl className="space-y-4">
      {sections.map((section) => (
        <div key={section.title}>
          <dt className="text-xs font-semibold text-muted-foreground">{section.title}</dt>
          <dd>
            <ul className="mt-1.5 space-y-1.5">
              {section.items.map((item) => {
                const { icon: Icon, className, label } = KINDS[item.kind];
                return (
                  <li key={`${item.kind}-${item.text}`} className="flex items-start gap-2 text-sm text-foreground">
                    <span className={`mt-px flex size-5 shrink-0 items-center justify-center rounded-full ${className}`}>
                      <Icon className="size-3" aria-hidden />
                    </span>
                    <span className={`min-w-0 break-words ${item.kind === "removed" ? "text-muted-foreground line-through" : ""}`}>
                      <span className="sr-only">{label}: </span>
                      {item.text}
                    </span>
                  </li>
                );
              })}
            </ul>
          </dd>
        </div>
      ))}
    </dl>
  );
}
