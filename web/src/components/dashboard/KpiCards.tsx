import Link from "next/link";
import { Zap, Star, Sparkles, CheckSquare } from "lucide-react";

interface KpiCardsProps {
  newCount: number;
  matchesCount: number;
  tailoredCount: number;
  appliedCount: number;
  /** Applications still in progress (shown in the Applied card's description). */
  appliedActiveCount?: number;
}

interface Kpi {
  title: string;
  value: number;
  href: string;
  description: string;
  icon: React.ReactNode;
  iconClasses: string;
  accentClasses: string;
}

export default function KpiCards({
  newCount,
  matchesCount,
  tailoredCount,
  appliedCount,
  appliedActiveCount,
}: KpiCardsProps) {
  const kpis: Kpi[] = [
    {
      title: "New Jobs",
      value: newCount,
      href: "/jobs/new",
      description: "Freshly scraped, awaiting your review",
      icon: <Zap className="h-5 w-5" />,
      iconClasses: "bg-warning-soft text-warning",
      accentClasses: "group-hover:border-warning-border",
    },
    {
      title: "Top Matches",
      value: matchesCount,
      href: "/jobs/top-matches",
      description: "Scored 50+ against your resume",
      icon: <Star className="h-5 w-5" />,
      iconClasses: "bg-primary-soft text-primary",
      accentClasses: "group-hover:border-primary-border",
    },
    {
      title: "Tailored & Ready",
      value: tailoredCount,
      href: "/jobs/tailored",
      description: "Custom resumes generated",
      icon: <Sparkles className="h-5 w-5" />,
      iconClasses: "bg-success-soft text-success",
      accentClasses: "group-hover:border-success-border",
    },
    {
      title: "Applied",
      value: appliedCount,
      href: "/jobs/applied",
      description:
        appliedActiveCount !== undefined
          ? `${appliedActiveCount} still in progress`
          : "Total applications submitted",
      icon: <CheckSquare className="h-5 w-5" />,
      iconClasses: "bg-info-soft text-info",
      accentClasses: "group-hover:border-info-border",
    },
  ];

  return (
    <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {kpis.map((kpi) => (
        <Link
          key={kpi.title}
          href={kpi.href}
          className={`group block rounded-2xl border border-border bg-card p-5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md ${kpi.accentClasses}`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`inline-flex items-center rounded-xl p-2.5 ${kpi.iconClasses}`}
            >
              {kpi.icon}
            </span>
            <span className="text-3xl font-bold tabular-nums text-foreground">
              {kpi.value}
            </span>
          </div>
          <h3 className="mt-4 text-sm font-semibold text-foreground">
            {kpi.title}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{kpi.description}</p>
        </Link>
      ))}
    </section>
  );
}
