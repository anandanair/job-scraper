import { AlertTriangle, Check } from "lucide-react";

const KINDS = {
  fit: { title: "Why you fit", icon: <Check className="mt-1 size-4 shrink-0 text-success" strokeWidth={3} aria-hidden /> },
  missing: { title: "What's missing", icon: <AlertTriangle className="mt-1 size-4 shrink-0 text-warning" aria-hidden /> },
};

/** Phones: reasons for or against a job, one per line. */
export default function Points({ kind, items, full = false }: { kind: keyof typeof KINDS; items: string[]; full?: boolean }) {
  const { title, icon } = KINDS[kind];
  return (
    <section>
      <h3 className="mb-1.5 text-sm font-semibold text-foreground">{title}</h3>
      <ul className="space-y-1.5">
        {items.map((text, i) => (
          <li key={i} className="flex gap-2 text-base leading-snug text-foreground-secondary">
            {icon}
            <span className={full ? "min-w-0 break-words" : "line-clamp-3"}>{text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
