import ReactMarkdown from "react-markdown";
import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarDays,
  Check,
  FileText,
  Flame,
  Home,
  Info,
  LayoutDashboard,
  ListChecks,
  Mail,
  Palette,
  PenLine,
  Rocket,
  Route,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  WandSparkles,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { WhatsNewEntry } from "@/lib/whats-new/bundled";
import type { NotesCard, NotesSection } from "@/lib/whats-new/notes";

const ICONS: Record<string, LucideIcon> = {
  sparkles: Sparkles,
  target: Target,
  flame: Flame,
  route: Route,
  palette: Palette,
  briefcase: Briefcase,
  "pen-line": PenLine,
  chart: BarChart3,
  "file-text": FileText,
  wand: WandSparkles,
  layout: LayoutDashboard,
  bell: Bell,
  shield: ShieldCheck,
  zap: Zap,
  rocket: Rocket,
  search: Search,
  mail: Mail,
  home: Home,
  calendar: CalendarDays,
  "list-checks": ListChecks,
};

/** Inline markdown only (bold, italics, code, links) inside a line of notes. */
function Inline({ text }: { text: string }) {
  return (
    <ReactMarkdown
      allowedElements={["p", "strong", "em", "code", "a"]}
      unwrapDisallowed
      components={{
        p: ({ children }) => <>{children}</>,
        a: ({ href, children }) => (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            {children}
          </a>
        ),
        code: ({ children }) => (
          <code className="rounded bg-surface-raised px-1 py-0.5 font-mono text-[0.85em]">
            {children}
          </code>
        ),
      }}
    >
      {text}
    </ReactMarkdown>
  );
}

export function formatReleaseDate(date: string | null): string | null {
  if (!date) return null;
  const d = new Date(`${date.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function FeatureCard({ card, size }: { card: NotesCard; size: "lg" | "sm" }) {
  const Icon = ICONS[card.icon || ""] || Sparkles;
  return (
    <div
      className={`group flex gap-3.5 rounded-2xl border border-border/70 bg-card transition-colors hover:border-primary-border/70 ${
        size === "lg" ? "p-4" : "p-3.5"
      }`}
    >
      <div
        className={`flex shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary transition-transform group-hover:scale-105 ${
          size === "lg" ? "size-10" : "size-8"
        }`}
      >
        <Icon className={size === "lg" ? "size-5" : "size-4"} />
      </div>
      <div className="min-w-0">
        <h4 className={`font-semibold text-foreground ${size === "lg" ? "text-[15px]" : "text-sm"}`}>
          {card.title}
        </h4>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          <Inline text={card.body} />
        </p>
      </div>
    </div>
  );
}

function Section({ section }: { section: NotesSection }) {
  if (section.kind === "fixed") {
    return (
      <div className="space-y-2.5">
        <SectionLabel icon={<Wrench className="size-3.5" />}>{section.heading}</SectionLabel>
        <ul className="space-y-2">
          {section.items.map((item, i) => (
            <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-foreground-secondary">
              <span className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                <Check className="size-3" strokeWidth={3} />
              </span>
              <span>
                <Inline text={item} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (section.kind === "notes") {
    return (
      <div className="flex gap-3 rounded-2xl border border-info-border/70 bg-info-soft/60 p-4 text-sm text-info-soft-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-info" />
        <div className="space-y-1.5">
          <p className="font-semibold">{section.heading}</p>
          {section.items.map((item, i) => (
            <p key={i} className="leading-relaxed">
              <Inline text={item} />
            </p>
          ))}
        </div>
      </div>
    );
  }

  const isNew = section.kind === "new";
  return (
    <div className="space-y-3">
      <SectionLabel icon={<Sparkles className="size-3.5" />}>{section.heading}</SectionLabel>
      {section.cards.length > 0 && (
        <div className={`grid gap-3 ${isNew ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3"}`}>
          {section.cards.map((card, i) => (
            <FeatureCard key={i} card={card} size={isNew ? "lg" : "sm"} />
          ))}
        </div>
      )}
      {section.items.length > 0 && (
        <ul className="space-y-1.5 pl-1">
          {section.items.map((item, i) => (
            <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-foreground-secondary">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/60" aria-hidden />
              <span>
                <Inline text={item} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SectionLabel({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-subtle-foreground">
      {icon}
      {children}
    </h3>
  );
}

type Status = "available" | "installed" | "current" | "unreleased";

const STATUS_PILL: Record<Status, { label: string; className: string }> = {
  available: { label: "Ready to install", className: "border-primary-border bg-primary-soft text-primary-soft-foreground" },
  current: { label: "You're on this version", className: "border-success-border bg-success-soft text-success-soft-foreground" },
  installed: { label: "Installed", className: "border-border bg-surface-raised text-muted-foreground" },
  unreleased: { label: "Not released yet", className: "border-warning-border bg-warning-soft text-warning-soft-foreground" },
};

export default function ReleaseEntry({
  entry,
  status,
  compact = false,
}: {
  entry: WhatsNewEntry;
  status: Status;
  /** Older installed versions: smaller title, same content. */
  compact?: boolean;
}) {
  const date = formatReleaseDate(entry.date);
  const pill = STATUS_PILL[status];

  return (
    <article id={`v${entry.version}`} className="scroll-mt-4 space-y-5">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-inverse px-2.5 py-0.5 font-mono font-semibold tabular-nums text-inverse-foreground">
            {entry.version === "next" ? "Next release" : `v${entry.version}`}
          </span>
          <span className={`rounded-full border px-2.5 py-0.5 font-medium ${pill.className}`}>
            {pill.label}
          </span>
          {date && <span className="text-subtle-foreground">{date}</span>}
        </div>
        {entry.title && (
          <h2
            className={`font-bold tracking-tight text-foreground ${
              compact ? "text-xl" : "text-2xl sm:text-3xl"
            }`}
          >
            {entry.title}
          </h2>
        )}
        {entry.summary && (
          <p className="max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
            <Inline text={entry.summary} />
          </p>
        )}
      </header>

      {entry.sections.map((section, i) => (
        <Section key={i} section={section} />
      ))}
    </article>
  );
}
