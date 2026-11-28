"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  X,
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
  const [deepError, setDeepError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  const loadDeepIntel = useCallback(
    async (force: boolean = false) => {
      if (!job?.company) return;
      const key = `${job.job_id}:${job.company.toLowerCase()}`;
      if (!force && loadedKey === key && deepProfile) return;

      if (force) setIsRefreshingDeep(true);
      else setIsLoadingDeep(true);
      setDeepError(null);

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
        setDeepError(err?.message || "Failed to fetch live company pulse");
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

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col border border-gray-100 overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between border-b border-indigo-900/40 gap-3 flex-wrap">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
              <Building className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold tracking-tight text-white">
                  {job.company || "Company Intelligence"}
                </h2>
                {ticker && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700">
                    {ticker}
                  </span>
                )}
                {isLoadingDeep || isRefreshingDeep ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-400/20 text-indigo-200 border border-indigo-400/30">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Researching 30d Pulse...
                  </span>
                ) : isCached ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30">
                    <Zap className="h-3 w-3" />
                    Supabase Cached
                  </span>
                ) : deepProfile || cachedIntel ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 border border-emerald-400/30">
                    <ShieldCheck className="h-3 w-3" />
                    Live Verified Intel
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-300 mt-0.5 flex-wrap">
                <span>
                  Role: <span className="text-indigo-200 font-medium">{job.job_title}</span> • {job.location || "Singapore"}
                </span>
                {domain && (
                  <a
                    href={`https://${domain}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-300 hover:text-white underline"
                  >
                    <Globe className="h-3 w-3" />
                    {domain}
                  </a>
                )}
                {industry && <span className="text-slate-400">• {industry}</span>}
                {headquarters && <span className="text-slate-400">• HQ: {headquarters}</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => loadDeepIntel(true)}
              disabled={isRefreshingDeep || isLoadingDeep}
              className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-100 border border-indigo-400/30 transition-all disabled:opacity-50 cursor-pointer gap-1.5"
              title="Refresh last 30 days news, HN, Reddit, GitHub & hiring signals without changing the job score"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingDeep ? "animate-spin" : ""}`} />
              {isRefreshingDeep ? "Refreshing..." : "Deep Refresh Intel"}
            </button>
            {onRescore && (
              <button
                onClick={onRescore}
                disabled={isRescoring}
                className="inline-flex items-center px-3.5 py-1.5 rounded-lg text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all disabled:opacity-50 cursor-pointer shadow-xs gap-1.5"
                title="Run live search to fetch fresh reviews & 30-day pulse and rescore this job"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRescoring ? "animate-spin" : ""}`} />
                {isRescoring ? "Rescoring..." : "Live Refresh & Rescore"}
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {deepError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0" />
              <span>{deepError}</span>
            </div>
          )}

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-3 flex flex-col justify-between">
              <span className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wider">
                Overall Match
              </span>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-2xl font-bold text-emerald-950">
                  {job.total_score ?? job.resume_score ?? "—"}
                </span>
                <span className="text-xs font-semibold text-emerald-700">%</span>
              </div>
            </div>

            <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl p-3 flex flex-col justify-between">
              <span className="text-[11px] font-semibold text-blue-800 uppercase tracking-wider">
                ATS Resume Fit
              </span>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-2xl font-bold text-blue-950">
                  {job.resume_score ?? "—"}
                </span>
                <span className="text-xs font-medium text-blue-600">/100</span>
              </div>
            </div>

            <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3 flex flex-col justify-between">
              <span className="text-[11px] font-semibold text-amber-800 uppercase tracking-wider">
                Dream Job Fit
              </span>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-2xl font-bold text-amber-950">
                  {job.dream_score ?? "—"}
                </span>
                <span className="text-xs font-medium text-amber-600">/100</span>
              </div>
            </div>

            <div className="bg-purple-50/70 border border-purple-200/80 rounded-xl p-3 flex flex-col justify-between">
              <span className="text-[11px] font-semibold text-purple-800 uppercase tracking-wider">
                Public / Glassdoor Rating
              </span>
              <div className="flex items-center gap-1.5 mt-1">
                {glassdoorRating ? (
                  <>
                    <Star className="h-5 w-5 fill-amber-400 text-amber-500" />
                    <span className="text-xl font-bold text-purple-950">
                      {glassdoorRating.toFixed(1)}
                    </span>
                    <span className="text-xs text-purple-700">/ 5.0</span>
                  </>
                ) : reviewsCount ? (
                  <span className="text-sm font-bold text-purple-900">
                    {reviewsCount.toLocaleString()} Reviews
                  </span>
                ) : snippets.length > 0 ? (
                  <span className="text-xs font-bold text-purple-900">Indexed Reviews</span>
                ) : (
                  <span className="text-xs font-medium text-gray-500">Not indexed</span>
                )}
              </div>
            </div>
          </div>

          {/* Section 1: AI Company Dossier (Last 30 Days Synthesis) */}
          {(dossier || isLoadingDeep) && (
            <div className="bg-indigo-50/40 rounded-xl border border-indigo-200/80 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-indigo-200/60 pb-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-indigo-950">
                    AI Company Dossier (Last 30 Days)
                  </h3>
                </div>
                {dossier?.generated_at && (
                  <span className="text-[11px] text-indigo-600">
                    Synthesized: {new Date(dossier.generated_at).toLocaleDateString()}
                  </span>
                )}
              </div>

              {isLoadingDeep && !dossier ? (
                <div className="flex items-center gap-2 text-xs text-indigo-700 py-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Gathering Hacker News, validated Reddit threads, GitHub, and ATS hiring signals...</span>
                </div>
              ) : dossier ? (
                <div className="space-y-3 text-xs">
                  {dossier.overview && (
                    <p className="text-slate-800 leading-relaxed bg-white p-3 rounded-lg border border-indigo-100">
                      {dossier.overview}
                    </p>
                  )}

                  {dossier.red_flags?.length > 0 && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-950 space-y-1">
                      <span className="font-bold flex items-center gap-1.5 text-red-800">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Verified Risk Signals
                      </span>
                      <ul className="list-disc list-inside space-y-0.5">
                        {dossier.red_flags.map((rf, i) => (
                          <li key={i}>{rf}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {dossier.recent_30d_events?.length > 0 && (
                    <div className="bg-white p-3 rounded-lg border border-indigo-100 space-y-1">
                      <span className="font-bold text-slate-900 block">Recent 30-Day Developments</span>
                      <ul className="list-disc list-inside space-y-0.5 text-slate-700">
                        {dossier.recent_30d_events.map((ev, i) => (
                          <li key={i}>{ev}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {dossier.culture_pros?.length > 0 && (
                      <div className="bg-emerald-50/60 border border-emerald-200 rounded-lg p-3 space-y-1">
                        <span className="font-bold text-emerald-900 block">Culture Pros</span>
                        <ul className="list-disc list-inside space-y-0.5 text-emerald-950">
                          {dossier.culture_pros.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {dossier.culture_cons?.length > 0 && (
                      <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3 space-y-1">
                        <span className="font-bold text-amber-900 block">Culture Friction / Cons</span>
                        <ul className="list-disc list-inside space-y-0.5 text-amber-950">
                          {dossier.culture_cons.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {dossier.engineering_reality && (
                    <div className="bg-white p-3 rounded-lg border border-slate-200 text-slate-800">
                      <span className="font-bold text-slate-900">Engineering Reality: </span>
                      <span>{dossier.engineering_reality}</span>
                    </div>
                  )}

                  {dossier.interview_angles?.length > 0 && (
                    <div className="bg-white p-3 rounded-lg border border-indigo-100 space-y-1">
                      <span className="font-bold text-indigo-950 block">Smart Interview Talking Points</span>
                      <ul className="list-disc list-inside space-y-0.5 text-slate-700">
                        {dossier.interview_angles.map((ang, i) => (
                          <li key={i}>{ang}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {/* Section 2: Hiring Signals (ATS Open Roles Snapshot) */}
          {hiring && hiring.total_open_roles > 0 && (
            <div className="bg-emerald-50/40 rounded-xl border border-emerald-200 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-emerald-200/70 pb-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-emerald-700" />
                  <h3 className="text-sm font-bold text-emerald-950">
                    Hiring Velocity & ATS Snapshot ({hiring.total_open_roles} open roles)
                  </h3>
                </div>
                {hiring.board_url && (
                  <a
                    href={hiring.board_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
                  >
                    {hiring.provider?.toUpperCase()} Board <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {hiring.top_departments.map((d, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-xs font-semibold text-emerald-900"
                  >
                    {d.name}: {d.count}
                  </span>
                ))}
              </div>

              {hiring.notable_roles?.length > 0 && (
                <div className="text-xs text-slate-700 space-y-1">
                  <span className="font-semibold text-slate-900 block">Notable Strategic / Senior Roles:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {hiring.notable_roles.map((r, i) => (
                      <a
                        key={i}
                        href={r.url || hiring.board_url || "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-0.5 rounded bg-white border border-slate-200 hover:border-emerald-400 text-[11px] text-slate-800"
                      >
                        {r.title}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Section 3: Verified Community & News Pulse (Last 30 Days) */}
          {deepProfile && (
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-slate-700" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Last 30 Days Verified Buzz (HN, Reddit, News, GitHub)
                  </h3>
                </div>
                {pulse?.entity_confidence && (
                  <span className="text-[11px] font-medium text-slate-500">
                    Entity match: {pulse.entity_confidence}
                  </span>
                )}
              </div>

              {!pulse ||
              (pulse.hn_stories.length === 0 &&
                pulse.reddit_threads.length === 0 &&
                pulse.news.length === 0 &&
                !pulse.github_activity) ? (
                <p className="text-xs text-slate-500 italic">
                  No verified Hacker News, Reddit, or news discussions cleared the strict employer relevance filter in the last 30 days.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {[...pulse.hn_stories, ...pulse.reddit_threads, ...pulse.news].map((item) => (
                    <div
                      key={item.id}
                      className="p-3 bg-white rounded-lg border border-slate-200 text-xs space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                              item.source === "hackernews"
                                ? "bg-orange-100 text-orange-800 border-orange-300"
                                : item.source === "reddit"
                                  ? "bg-red-100 text-red-800 border-red-300"
                                  : "bg-sky-100 text-sky-800 border-sky-300"
                            }`}
                          >
                            {item.source === "hackernews"
                              ? "Hacker News"
                              : item.source === "reddit"
                                ? `Reddit · r/${item.subreddit || "reddit"}`
                                : "News"}
                          </span>
                          <span className="font-bold text-slate-900">{item.title}</span>
                          {typeof item.points === "number" && (
                            <span className="text-[11px] text-slate-500">
                              {item.points} pts{typeof item.comments_count === "number" ? ` · ${item.comments_count} comments` : ""}
                            </span>
                          )}
                          {item.published_at && (
                            <span className="text-[11px] text-slate-400">{item.published_at}</span>
                          )}
                        </div>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center text-indigo-600 hover:text-indigo-800 text-[11px] font-medium flex-shrink-0"
                        >
                          Open <ExternalLink className="h-3 w-3 ml-1" />
                        </a>
                      </div>
                      <p className="text-slate-600 leading-normal">{item.snippet}</p>
                      {item.top_comment && (
                        <blockquote className="pl-2.5 border-l-2 border-indigo-300 text-slate-700 bg-slate-50/70 py-1.5 pr-2 rounded-r text-[11px]">
                          &ldquo;{item.top_comment.text}&rdquo; —{" "}
                          <span className="font-semibold">{item.top_comment.author}</span>
                        </blockquote>
                      )}
                    </div>
                  ))}

                  {pulse.github_activity && (
                    <div className="p-3 bg-white rounded-lg border border-slate-200 text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 flex items-center gap-1.5">
                          <GitBranch className="h-3.5 w-3.5 text-slate-700" />
                          GitHub Org: {pulse.github_activity.org}
                        </span>
                        <a
                          href={pulse.github_activity.org_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center text-indigo-600 hover:text-indigo-800 text-[11px] font-medium"
                        >
                          View Org <ExternalLink className="h-3 w-3 ml-1" />
                        </a>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {pulse.github_activity.top_repos.map((r) => (
                          <a
                            key={r.name}
                            href={r.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded bg-slate-50 border border-slate-200 hover:border-indigo-300 text-[11px] text-slate-800"
                          >
                            <span className="font-semibold">{r.name}</span> · ★ {r.stars.toLocaleString()}
                            {r.language ? ` · ${r.language}` : ""}
                          </a>
                        ))}
                      </div>
                      {pulse.github_activity.recent_releases.length > 0 && (
                        <p className="text-[11px] text-slate-600">
                          Recent releases:{" "}
                          {pulse.github_activity.recent_releases
                            .map((rel) => `${rel.repo} ${rel.tag}${rel.published_at ? ` (${rel.published_at})` : ""}`)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section 4: Dream Job Evaluation Breakdown (only when scored in Dream Mode) */}
          {breakdown && dreamCraft !== undefined && (
            <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-gray-900">
                    Dream Job Alignment Breakdown
                  </h3>
                </div>
                <span className="text-xs font-medium text-gray-500">
                  Total 100 Points
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-gray-700 flex items-center gap-1">
                      <Briefcase className="h-3.5 w-3.5 text-indigo-500" />
                      Tech Stack & Craft Match
                    </span>
                    <span className="font-bold text-indigo-700">{dreamCraft} / 35</span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-indigo-600 h-2 rounded-full transition-all"
                      style={{ width: `${(dreamCraft / 35) * 100}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-gray-700 flex items-center gap-1">
                      <Layers className="h-3.5 w-3.5 text-blue-500" />
                      Workplace Model
                    </span>
                    <span className="font-bold text-blue-700">
                      {dreamWorkplace !== undefined ? `${dreamWorkplace} / 25` : "—"}
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-blue-600 h-2 rounded-full transition-all"
                      style={{ width: `${dreamWorkplace !== undefined ? (dreamWorkplace / 25) * 100 : 0}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-gray-700 flex items-center gap-1">
                      <Award className="h-3.5 w-3.5 text-purple-500" />
                      Seniority & Growth Scope
                    </span>
                    <span className="font-bold text-purple-700">
                      {dreamSeniority !== undefined ? `${dreamSeniority} / 20` : "—"}
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-purple-600 h-2 rounded-full transition-all"
                      style={{ width: `${dreamSeniority !== undefined ? (dreamSeniority / 20) * 100 : 0}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-gray-700 flex items-center gap-1">
                      <Flame className="h-3.5 w-3.5 text-amber-500" />
                      Culture, Reputation & WLB
                    </span>
                    <span className="font-bold text-amber-700">
                      {dreamCulture !== undefined ? `${dreamCulture} / 20` : "—"}
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-amber-600 h-2 rounded-full transition-all"
                      style={{ width: `${dreamCulture !== undefined ? (dreamCulture / 20) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {breakdown?.culture_analysis && (
                <div
                  className={`p-3.5 rounded-xl border text-xs leading-relaxed space-y-1.5 mt-2 ${
                    dreamCulture !== undefined && dreamCulture <= 8
                      ? "bg-red-50/90 border-red-200 text-red-950"
                      : dreamCulture !== undefined && dreamCulture <= 14
                        ? "bg-amber-50/90 border-amber-200 text-amber-950"
                        : "bg-emerald-50/90 border-emerald-200 text-emerald-950"
                  }`}
                >
                  <span className="font-bold flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-indigo-600" />
                    AI Evaluation of Company Intel & Workplace Reality:
                  </span>
                  <p className="pt-0.5 leading-relaxed">{breakdown.culture_analysis}</p>
                </div>
              )}
            </div>
          )}

          {/* Section 5: Employee Sentiment & Review Excerpts */}
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <div className="flex items-center gap-2">
                <Newspaper className="h-4 w-4 text-slate-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  Employee Reviews & Glassdoor Snippets
                </h3>
              </div>
              {(deepProfile?.updated_at || cachedIntel?.retrieved_at) && (
                <span className="text-[11px] text-slate-500">
                  Fetched:{" "}
                  {new Date(
                    (deepProfile?.updated_at || cachedIntel?.retrieved_at) as string
                  ).toLocaleDateString()}
                </span>
              )}
            </div>

            {cultureSummary ? (
              <div className="p-3 bg-white rounded-lg border border-slate-200 text-xs text-slate-800 leading-relaxed">
                <span className="font-semibold text-slate-900 block mb-1">
                  Employee Sentiment Summary:
                </span>
                {cultureSummary}
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic">
                No Glassdoor or review summary indexed for this company yet.
              </p>
            )}

            {snippets.length > 0 && (
              <div className="space-y-2 pt-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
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
                        className="p-3 bg-white rounded-lg border border-slate-200 text-xs hover:border-indigo-300 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 flex-shrink-0">
                              {label}
                            </span>
                            <span className="font-bold text-slate-900">{item.title}</span>
                          </div>
                          {item.link && (
                            <a
                              href={item.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center text-indigo-600 hover:text-indigo-800 text-[11px] font-medium flex-shrink-0"
                            >
                              Verify <ExternalLink className="h-3 w-3 ml-1" />
                            </a>
                          )}
                        </div>
                        <p className="text-slate-600 mt-1 leading-normal">{item.snippet}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Section 6: Skill Insights & Red Flags */}
          {breakdown && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-3.5 space-y-1.5">
                  <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5 uppercase tracking-wide">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    Matched Core Skills ({breakdown.matched_skills?.length || 0})
                  </span>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {(breakdown.matched_skills || []).length > 0 ? (
                      breakdown.matched_skills.map((s, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-100/70 text-emerald-800 rounded-md"
                        >
                          {s}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-gray-500">None extracted</span>
                    )}
                  </div>
                </div>

                <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-3.5 space-y-1.5">
                  <span className="text-xs font-bold text-amber-800 flex items-center gap-1.5 uppercase tracking-wide">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                    Missing / Skill Gaps ({breakdown.skill_gaps?.length || 0})
                  </span>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {(breakdown.skill_gaps || []).length > 0 ? (
                      breakdown.skill_gaps.map((s, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 text-[11px] font-semibold bg-amber-100/70 text-amber-800 rounded-md"
                        >
                          {s}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-emerald-700 font-medium">None detected!</span>
                    )}
                  </div>
                </div>
              </div>

              {breakdown.red_flags && breakdown.red_flags.length > 0 && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900 flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-red-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block mb-1">Detected Job Warnings & Red Flags:</span>
                    <ul className="list-disc list-inside space-y-0.5">
                      {breakdown.red_flags.map((rf, idx) => (
                        <li key={idx}>{rf}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {breakdown.actionable_advice && (
                <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-950 flex items-start gap-2.5">
                  <Sparkles className="h-4 w-4 text-indigo-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Career Coach Recommendation: </span>
                    <span>{breakdown.actionable_advice}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-gray-50 border-t border-gray-200 flex items-center justify-between text-xs text-gray-500">
          <span>Company Intel v2 · Wikidata, 3-rung keyless search, HN, validated Reddit, GitHub & ATS signals.</span>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-gray-200 hover:bg-gray-300 text-gray-800 font-medium transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
