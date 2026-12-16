"use client";

import React, { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import {
  Building,
  Star,
  ExternalLink,
  ShieldCheck,
  Zap,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Briefcase,
  Flame,
  Award,
  Layers,
  RefreshCw,
  Globe,
  MessageSquare,
  GitBranch,
  Newspaper,
  Users,
  Loader2,
} from "lucide-react";
import { CompanyProfile, Job, ScoreBreakdown } from "@/types";
import {
  AppDialog,
  AppDialogBody,
  AppDialogFooter,
  AppDialogHeader,
  AppDialogSubHeader,
} from "@/components/ui/app-dialog";

interface CompanyIntelModalProps {
  job: Job | null;
  isOpen: boolean;
  onClose: () => void;
  onRescore?: () => Promise<void>;
  isRescoring?: boolean;
}

export function CompanyIntelModal({
  job,
  isOpen,
  onClose,
  onRescore,
  isRescoring = false,
}: CompanyIntelModalProps) {
  const [deepProfile, setDeepProfile] = useState<CompanyProfile | null>(null);
  const [isLoadingDeep, setIsLoadingDeep] = useState(false);
  const [isRefreshingDeep, setIsRefreshingDeep] = useState(false);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  const loadDeepIntel = useCallback(
    async (force: boolean = false) => {
      if (!job?.company) return;
      const key = `${job.job_id}:${job.company.toLowerCase()}`;
      if (!force && loadedKey === key && deepProfile) return;

      if (force) setIsRefreshingDeep(true);
      else setIsLoadingDeep(true);

      try {
        const res = force
          ? await fetch(`/api/companies/${encodeURIComponent(job.company)}/intel`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jobId: job.job_id, force: true }),
            })
          : await fetch(
              `/api/companies/${encodeURIComponent(job.company)}/intel?jobId=${encodeURIComponent(job.job_id)}`
            );

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || "Failed to load deep company intelligence");
        }
        setDeepProfile(data.profile || null);
        setLoadedKey(key);
      } catch (err: any) {
        toast.warning(err?.message || "Failed to fetch live company pulse");
      } finally {
        setIsLoadingDeep(false);
        setIsRefreshingDeep(false);
      }
    },
    [job?.job_id, job?.company, loadedKey, deepProfile]
  );

  useEffect(() => {
    if (!isOpen || !job?.company) return;
    const key = `${job.job_id}:${job.company.toLowerCase()}`;
    if (loadedKey !== key) {
      setDeepProfile(null);
      loadDeepIntel(false);
    }
  }, [isOpen, job?.job_id, job?.company, loadedKey, loadDeepIntel]);

  if (!isOpen || !job) return null;

  const breakdown: ScoreBreakdown | undefined = job.score_breakdown || undefined;
  const cachedIntel = breakdown?.company_intel;

  const glassdoorRating = deepProfile?.glassdoor_rating ?? cachedIntel?.glassdoor_rating;
  const reviewsCount = deepProfile?.glassdoor_reviews_count ?? cachedIntel?.glassdoor_reviews_count;
  const isCached = deepProfile ? deepProfile.is_deep_cached : cachedIntel?.is_cached;
  const snippets = deepProfile?.source_snippets?.length
    ? deepProfile.source_snippets
    : cachedIntel?.source_snippets || [];
  const cultureSummary = deepProfile?.culture_summary || cachedIntel?.summary;

  const domain = deepProfile?.domain || cachedIntel?.domain;
  const ticker = deepProfile?.ticker || cachedIntel?.ticker;
  const industry = deepProfile?.industry || cachedIntel?.industry;
  const headquarters = deepProfile?.headquarters || cachedIntel?.headquarters;

  const pulse = deepProfile?.pulse_data;
  const dossier = deepProfile?.dossier;
  const hiring = deepProfile?.hiring_snapshot;

  const dreamCraft = breakdown?.dream_craft_score;
  const dreamWorkplace = breakdown?.dream_workplace_score;
  const dreamSeniority = breakdown?.dream_seniority_score;
  const dreamCulture = breakdown?.dream_culture_score;

  const statusBadge = isLoadingDeep || isRefreshingDeep ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary-soft-foreground">
      <Loader2 className="h-3 w-3 animate-spin" />
      Researching 30d Pulse...
    </span>
  ) : isCached ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning-soft px-2.5 py-0.5 text-[11px] font-semibold text-warning-soft-foreground">
      <Zap className="h-3 w-3 text-warning" />
      Supabase Cached
    </span>
  ) : deepProfile || cachedIntel ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-soft px-2.5 py-0.5 text-[11px] font-semibold text-success-soft-foreground">
      <ShieldCheck className="h-3 w-3 text-success" />
      Live Verified Intel
    </span>
  ) : null;

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      size="xl"
    >
      <AppDialogHeader
        icon={<Building className="size-5" />}
        tone="brand"
        title={job.company || "Company Intelligence"}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            {ticker && (
              <span className="rounded-md border border-border bg-surface-raised px-2 py-0.5 text-[11px] font-semibold text-foreground-secondary">
                {ticker}
              </span>
            )}
            {statusBadge}
          </div>
        }
        description={
          <span>
            Role: <span className="font-medium text-foreground-secondary">{job.job_title}</span>
            {" · "}
            {job.location || "Singapore"}
          </span>
        }
      />

      {/* Entity Meta & Refresh Toolbar */}
      <AppDialogSubHeader className="flex flex-wrap items-center justify-between gap-3 py-2.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {domain && (
            <a
              href={`https://${domain}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary hover:text-primary-soft-foreground hover:underline"
            >
              <Globe className="size-3.5" />
              {domain}
            </a>
          )}
          {industry && <span>{industry}</span>}
          {headquarters && <span>HQ: {headquarters}</span>}
          {!domain && !industry && !headquarters && (
            <span>Public employer signals &amp; rubric evaluation</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadDeepIntel(true)}
            disabled={isRefreshingDeep || isLoadingDeep}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised disabled:opacity-50 cursor-pointer"
            title="Refresh last 30 days news, HN, Reddit, GitHub & hiring signals without changing the job score"
          >
            <RefreshCw className={`size-3.5 ${isRefreshingDeep ? "animate-spin" : ""}`} />
            {isRefreshingDeep ? "Refreshing..." : "Deep Refresh Intel"}
          </button>
          {onRescore && (
            <button
              type="button"
              onClick={onRescore}
              disabled={isRescoring}
              className="inline-flex items-center gap-1.5 rounded-lg bg-inverse px-3 py-1.5 text-xs font-semibold text-inverse-foreground shadow-2xs transition-colors hover:bg-inverse-hover disabled:opacity-50 cursor-pointer"
              title="Run live search to fetch fresh reviews & 30-day pulse and rescore this job"
            >
              <RefreshCw className={`size-3.5 ${isRescoring ? "animate-spin" : ""}`} />
              {isRescoring ? "Rescoring..." : "Live Refresh & Rescore"}
            </button>
          )}
        </div>
      </AppDialogSubHeader>

      <AppDialogBody className="space-y-5 bg-muted/40">
        {/* Quick Metrics Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-border/80 bg-card p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Overall Match
              </span>
              <span className="size-2 rounded-full bg-success" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="text-2xl font-bold tracking-tight text-foreground">
                {job.total_score ?? job.resume_score ?? "—"}
              </span>
              <span className="text-xs font-medium text-subtle-foreground">%</span>
            </div>
          </div>

          <div className="rounded-xl border border-border/80 bg-card p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                ATS Resume Fit
              </span>
              <span className="size-2 rounded-full bg-primary" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="text-2xl font-bold tracking-tight text-foreground">
                {job.resume_score ?? "—"}
              </span>
              <span className="text-xs font-medium text-subtle-foreground">/100</span>
            </div>
          </div>

          <div className="rounded-xl border border-border/80 bg-card p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Dream Job Fit
              </span>
              <span className="size-2 rounded-full bg-warning" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="text-2xl font-bold tracking-tight text-foreground">
                {job.dream_score ?? "—"}
              </span>
              <span className="text-xs font-medium text-subtle-foreground">/100</span>
            </div>
          </div>

          <div className="rounded-xl border border-border/80 bg-card p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Glassdoor Rating
              </span>
              <Star className="size-3.5 fill-warning text-warning" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-1">
              {glassdoorRating ? (
                <>
                  <span className="text-2xl font-bold tracking-tight text-foreground">
                    {glassdoorRating.toFixed(1)}
                  </span>
                  <span className="text-xs font-medium text-subtle-foreground">/ 5.0</span>
                </>
              ) : reviewsCount ? (
                <span className="text-sm font-semibold text-foreground-secondary">
                  {reviewsCount.toLocaleString()} Reviews
                </span>
              ) : snippets.length > 0 ? (
                <span className="text-xs font-semibold text-foreground-secondary">Indexed Reviews</span>
              ) : (
                <span className="text-xs font-medium text-subtle-foreground">Not indexed</span>
              )}
            </div>
          </div>
        </div>

        {/* Section 1: AI Company Dossier (Last 30 Days Synthesis) */}
        {(dossier || isLoadingDeep) && (
          <section className="rounded-xl border border-border/80 bg-card p-4 sm:p-5 space-y-3.5 shadow-2xs">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">
                  AI Company Dossier (Last 30 Days)
                </h3>
              </div>
              {dossier?.generated_at && (
                <span className="text-[11px] text-muted-foreground">
                  Synthesized {new Date(dossier.generated_at).toLocaleDateString()}
                </span>
              )}
            </div>

            {isLoadingDeep && !dossier ? (
              <div className="flex items-center gap-2.5 py-2 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-primary" />
                <span>Gathering Hacker News, validated Reddit threads, GitHub, and ATS hiring signals...</span>
              </div>
            ) : dossier ? (
              <div className="space-y-3 text-xs">
                {dossier.overview && (
                  <p className="rounded-lg border border-border/70 bg-muted/70 p-3.5 leading-relaxed text-foreground-secondary">
                    {dossier.overview}
                  </p>
                )}

                {dossier.red_flags?.length > 0 && (
                  <div className="space-y-1.5 rounded-lg border border-danger-border bg-danger-soft/80 p-3.5 text-danger-soft-foreground">
                    <span className="flex items-center gap-1.5 font-semibold text-danger-soft-foreground">
                      <AlertTriangle className="size-3.5" />
                      Verified Risk Signals
                    </span>
                    <ul className="list-inside list-disc space-y-1">
                      {dossier.red_flags.map((rf, i) => (
                        <li key={i}>{rf}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {dossier.recent_30d_events?.length > 0 && (
                  <div className="space-y-1.5 rounded-lg border border-border/70 bg-muted/50 p-3.5">
                    <span className="block font-semibold text-foreground">
                      Recent 30-Day Developments
                    </span>
                    <ul className="list-inside list-disc space-y-1 text-foreground-secondary">
                      {dossier.recent_30d_events.map((ev, i) => (
                        <li key={i}>{ev}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {(dossier.culture_pros?.length > 0 || dossier.culture_cons?.length > 0) && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {dossier.culture_pros?.length > 0 && (
                      <div className="space-y-1.5 rounded-lg border border-success-border/80 bg-success-soft/50 p-3.5">
                        <span className="block font-semibold text-success-soft-foreground">Culture Pros</span>
                        <ul className="list-inside list-disc space-y-1 text-success-soft-foreground">
                          {dossier.culture_pros.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {dossier.culture_cons?.length > 0 && (
                      <div className="space-y-1.5 rounded-lg border border-warning-border/80 bg-warning-soft/50 p-3.5">
                        <span className="block font-semibold text-warning-soft-foreground">
                          Culture Friction / Cons
                        </span>
                        <ul className="list-inside list-disc space-y-1 text-warning-soft-foreground">
                          {dossier.culture_cons.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {dossier.engineering_reality && (
                  <div className="rounded-lg border border-border/70 bg-muted/50 p-3.5 leading-relaxed text-foreground-secondary">
                    <span className="font-semibold text-foreground">Engineering Reality: </span>
                    <span>{dossier.engineering_reality}</span>
                  </div>
                )}

                {dossier.interview_angles?.length > 0 && (
                  <div className="space-y-1.5 rounded-lg border border-primary-border/70 bg-primary-soft/40 p-3.5">
                    <span className="block font-semibold text-primary-soft-foreground">
                      Smart Interview Talking Points
                    </span>
                    <ul className="list-inside list-disc space-y-1 text-foreground-secondary">
                      {dossier.interview_angles.map((ang, i) => (
                        <li key={i}>{ang}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : null}
          </section>
        )}

        {/* Section 2: Hiring Signals (ATS Open Roles Snapshot) */}
        {hiring && hiring.total_open_roles > 0 && (
          <section className="rounded-xl border border-border/80 bg-card p-4 sm:p-5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <div className="flex items-center gap-2">
                <Users className="size-4 text-success" />
                <h3 className="text-sm font-semibold text-foreground">
                  Hiring Velocity &amp; ATS Snapshot ({hiring.total_open_roles} open roles)
                </h3>
              </div>
              {hiring.board_url && (
                <a
                  href={hiring.board_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  {hiring.provider?.toUpperCase()} Board <ExternalLink className="size-3" />
                </a>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {hiring.top_departments.map((d, i) => (
                <span
                  key={i}
                  className="rounded-lg border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground-secondary"
                >
                  {d.name}: <span className="font-semibold text-foreground">{d.count}</span>
                </span>
              ))}
            </div>

            {hiring.notable_roles?.length > 0 && (
              <div className="space-y-1.5 text-xs text-foreground-secondary">
                <span className="block font-semibold text-foreground">
                  Notable Strategic / Senior Roles:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {hiring.notable_roles.map((r, i) => (
                    <a
                      key={i}
                      href={r.url || hiring.board_url || "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-md border border-border bg-card px-2.5 py-1 text-[11px] text-foreground-secondary transition-colors hover:border-primary/50 hover:text-primary-soft-foreground"
                    >
                      {r.title}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Section 3: Verified Community & News Pulse (Last 30 Days) */}
        {deepProfile && (
          <section className="rounded-xl border border-border/80 bg-card p-4 sm:p-5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <div className="flex items-center gap-2">
                <MessageSquare className="size-4 text-muted-foreground" />
                <h3 className="text-sm font-semibold text-foreground">
                  Last 30 Days Verified Buzz (HN, Reddit, News, GitHub)
                </h3>
              </div>
              {pulse?.entity_confidence && (
                <span className="text-[11px] font-medium text-muted-foreground">
                  Entity match: {pulse.entity_confidence}
                </span>
              )}
            </div>

            {!pulse ||
            (pulse.hn_stories.length === 0 &&
              pulse.reddit_threads.length === 0 &&
              pulse.news.length === 0 &&
              !pulse.github_activity) ? (
              <p className="text-xs italic text-muted-foreground">
                No verified Hacker News, Reddit, or news discussions cleared the strict employer relevance filter in the last 30 days.
              </p>
            ) : (
              <div className="space-y-2.5">
                {[...pulse.hn_stories, ...pulse.reddit_threads, ...pulse.news].map((item) => (
                  <div
                    key={item.id}
                    className="space-y-1.5 rounded-lg border border-border/80 bg-muted/50 p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                            item.source === "hackernews"
                              ? "border-orange-border bg-orange-soft text-orange-soft-foreground"
                              : item.source === "reddit"
                                ? "border-danger-border bg-danger-soft text-danger-soft-foreground"
                                : "border-info-border bg-info-soft text-info-soft-foreground"
                          }`}
                        >
                          {item.source === "hackernews"
                            ? "Hacker News"
                            : item.source === "reddit"
                              ? `Reddit · r/${item.subreddit || "reddit"}`
                              : "News"}
                        </span>
                        <span className="font-semibold text-foreground">{item.title}</span>
                        {typeof item.points === "number" && (
                          <span className="text-[11px] text-muted-foreground">
                            {item.points} pts
                            {typeof item.comments_count === "number"
                              ? ` · ${item.comments_count} comments`
                              : ""}
                          </span>
                        )}
                        {item.published_at && (
                          <span className="text-[11px] text-subtle-foreground">{item.published_at}</span>
                        )}
                      </div>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center text-[11px] font-medium text-primary hover:text-primary-soft-foreground"
                      >
                        Open <ExternalLink className="ml-1 size-3" />
                      </a>
                    </div>
                    <p className="leading-normal text-muted-foreground">{item.snippet}</p>
                    {item.top_comment && (
                      <blockquote className="rounded-r border-l-2 border-primary/50 bg-card py-1.5 pr-2 pl-2.5 text-[11px] text-foreground-secondary">
                        &ldquo;{item.top_comment.text}&rdquo; —{" "}
                        <span className="font-semibold">{item.top_comment.author}</span>
                      </blockquote>
                    )}
                  </div>
                ))}

                {pulse.github_activity && (
                  <div className="space-y-2 rounded-lg border border-border/80 bg-muted/50 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-semibold text-foreground">
                        <GitBranch className="size-3.5 text-foreground-secondary" />
                        GitHub Org: {pulse.github_activity.org}
                      </span>
                      <a
                        href={pulse.github_activity.org_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center text-[11px] font-medium text-primary hover:text-primary-soft-foreground"
                      >
                        View Org <ExternalLink className="ml-1 size-3" />
                      </a>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {pulse.github_activity.top_repos.map((r) => (
                        <a
                          key={r.name}
                          href={r.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded border border-border bg-card px-2 py-1 text-[11px] text-foreground-secondary hover:border-primary/50"
                        >
                          <span className="font-semibold">{r.name}</span> · ★{" "}
                          {r.stars.toLocaleString()}
                          {r.language ? ` · ${r.language}` : ""}
                        </a>
                      ))}
                    </div>
                    {pulse.github_activity.recent_releases.length > 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        Recent releases:{" "}
                        {pulse.github_activity.recent_releases
                          .map(
                            (rel) =>
                              `${rel.repo} ${rel.tag}${rel.published_at ? ` (${rel.published_at})` : ""}`
                          )
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Section 4: Dream Job Evaluation Breakdown */}
        {breakdown && dreamCraft !== undefined && (
          <section className="rounded-xl border border-border/80 bg-card p-4 sm:p-5 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">
                  Dream Job Alignment Breakdown
                </h3>
              </div>
              <span className="text-xs font-medium text-muted-foreground">Total 100 Points</span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-foreground-secondary">
                    <Briefcase className="size-3.5 text-primary" />
                    Tech Stack &amp; Craft Match
                  </span>
                  <span className="font-semibold text-foreground">{dreamCraft} / 35</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-raised">
                  <div
                    className="h-2 rounded-full bg-primary transition-all"
                    style={{ width: `${(dreamCraft / 35) * 100}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-foreground-secondary">
                    <Layers className="size-3.5 text-info" />
                    Workplace Model
                  </span>
                  <span className="font-semibold text-foreground">
                    {dreamWorkplace !== undefined ? `${dreamWorkplace} / 25` : "—"}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-raised">
                  <div
                    className="h-2 rounded-full bg-info transition-all"
                    style={{
                      width: `${dreamWorkplace !== undefined ? (dreamWorkplace / 25) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-foreground-secondary">
                    <Award className="size-3.5 text-purple" />
                    Seniority &amp; Growth Scope
                  </span>
                  <span className="font-semibold text-foreground">
                    {dreamSeniority !== undefined ? `${dreamSeniority} / 20` : "—"}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-raised">
                  <div
                    className="h-2 rounded-full bg-purple transition-all"
                    style={{
                      width: `${dreamSeniority !== undefined ? (dreamSeniority / 20) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-foreground-secondary">
                    <Flame className="size-3.5 text-warning" />
                    Culture, Reputation &amp; WLB
                  </span>
                  <span className="font-semibold text-foreground">
                    {dreamCulture !== undefined ? `${dreamCulture} / 20` : "—"}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-raised">
                  <div
                    className="h-2 rounded-full bg-warning transition-all"
                    style={{
                      width: `${dreamCulture !== undefined ? (dreamCulture / 20) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            {breakdown?.culture_analysis && (
              <div
                className={`space-y-1.5 rounded-lg border p-3.5 text-xs leading-relaxed ${
                  dreamCulture !== undefined && dreamCulture <= 8
                    ? "border-danger-border bg-danger-soft/70 text-danger-soft-foreground"
                    : dreamCulture !== undefined && dreamCulture <= 14
                      ? "border-warning-border bg-warning-soft/70 text-warning-soft-foreground"
                      : "border-success-border bg-success-soft/70 text-success-soft-foreground"
                }`}
              >
                <span className="flex items-center gap-1.5 font-semibold">
                  <Sparkles className="size-3.5 text-primary" />
                  AI Evaluation of Company Intel &amp; Workplace Reality:
                </span>
                <p className="leading-relaxed">{breakdown.culture_analysis}</p>
              </div>
            )}
          </section>
        )}

        {/* Section 5: Employee Sentiment & Review Excerpts */}
        <section className="rounded-xl border border-border/80 bg-card p-4 sm:p-5 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between border-b border-border pb-2.5">
            <div className="flex items-center gap-2">
              <Newspaper className="size-4 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">
                Employee Reviews &amp; Glassdoor Snippets
              </h3>
            </div>
            {(deepProfile?.updated_at || cachedIntel?.retrieved_at) && (
              <span className="text-[11px] text-muted-foreground">
                Fetched{" "}
                {new Date(
                  (deepProfile?.updated_at || cachedIntel?.retrieved_at) as string
                ).toLocaleDateString()}
              </span>
            )}
          </div>

          {cultureSummary ? (
            <div className="rounded-lg border border-border/70 bg-muted/60 p-3.5 text-xs leading-relaxed text-foreground-secondary">
              <span className="mb-1 block font-semibold text-foreground">
                Employee Sentiment Summary:
              </span>
              {cultureSummary}
            </div>
          ) : (
            <p className="text-xs italic text-muted-foreground">
              No Glassdoor or review summary indexed for this company yet.
            </p>
          )}

          {snippets.length > 0 && (
            <div className="space-y-2 pt-1">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Verified Review Sources ({snippets.length})
              </span>
              <div className="space-y-2">
                {snippets.map((item, idx) => {
                  const isGlassdoor = item.link.includes("glassdoor");
                  const isIndeed = item.link.includes("indeed.com");
                  const isJobStreet = item.link.includes("jobstreet");
                  const label = isGlassdoor
                    ? "Glassdoor"
                    : isIndeed
                      ? "Indeed"
                      : isJobStreet
                        ? "JobStreet"
                        : "Web";

                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-border/80 bg-muted/50 p-3 text-xs transition-colors hover:border-primary-border"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="shrink-0 rounded border border-success-border bg-success-soft px-1.5 py-0.5 text-[10px] font-semibold text-success-soft-foreground">
                            {label}
                          </span>
                          <span className="font-semibold text-foreground">{item.title}</span>
                        </div>
                        {item.link && (
                          <a
                            href={item.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center text-[11px] font-medium text-primary hover:text-primary-soft-foreground"
                          >
                            Verify <ExternalLink className="ml-1 size-3" />
                          </a>
                        )}
                      </div>
                      <p className="mt-1 leading-normal text-muted-foreground">{item.snippet}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Section 6: Skill Insights & Red Flags */}
        {breakdown && (
          <section className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-foreground-secondary">
                  <CheckCircle2 className="size-3.5 text-success" />
                  Matched Core Skills ({breakdown.matched_skills?.length || 0})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(breakdown.matched_skills || []).length > 0 ? (
                    breakdown.matched_skills.map((s, idx) => (
                      <span
                        key={idx}
                        className="rounded-md border border-success-border/70 bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success-soft-foreground"
                      >
                        {s}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">None extracted</span>
                  )}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-foreground-secondary">
                  <AlertTriangle className="size-3.5 text-warning" />
                  Missing / Skill Gaps ({breakdown.skill_gaps?.length || 0})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(breakdown.skill_gaps || []).length > 0 ? (
                    breakdown.skill_gaps.map((s, idx) => (
                      <span
                        key={idx}
                        className="rounded-md border border-warning-border/70 bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning-soft-foreground"
                      >
                        {s}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs font-medium text-success-soft-foreground">None detected!</span>
                  )}
                </div>
              </div>
            </div>

            {breakdown.red_flags && breakdown.red_flags.length > 0 && (
              <div className="flex items-start gap-2.5 rounded-xl border border-danger-border bg-danger-soft/70 p-3.5 text-xs text-danger-soft-foreground">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
                <div>
                  <span className="mb-1 block font-semibold">
                    Detected Job Warnings &amp; Red Flags:
                  </span>
                  <ul className="list-inside list-disc space-y-0.5">
                    {breakdown.red_flags.map((rf, idx) => (
                      <li key={idx}>{rf}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {breakdown.actionable_advice && (
              <div className="flex items-start gap-2.5 rounded-xl border border-primary-border/80 bg-primary-soft/50 p-3.5 text-xs text-primary-soft-foreground">
                <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <span className="font-semibold">Career Coach Recommendation: </span>
                  <span>{breakdown.actionable_advice}</span>
                </div>
              </div>
            )}
          </section>
        )}
      </AppDialogBody>

      <AppDialogFooter meta="Company Intel v2 · Wikidata, 3-rung keyless search, HN, validated Reddit, GitHub & ATS signals.">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer"
        >
          Close
        </button>
      </AppDialogFooter>
    </AppDialog>
  );
}
