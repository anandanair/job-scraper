"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ScoreBadge, Spinner } from "@/components/setup/FirstRunParts";
import type { SightingRow } from "@/lib/sightings/rows";

type ListedSighting = SightingRow & { saved: boolean };
interface Page {
  rows: ListedSighting[];
  total: number;
  pageSize: number;
}

function SkippedRow({ row, onChecked }: { row: ListedSighting; onChecked: (row: ListedSighting) => void }) {
  const [checking, setChecking] = useState(false);
  const router = useRouter();

  const check = async () => {
    const id = `check-${row.id}`;
    setChecking(true);
    toast.loading("Scoring this job against your resume…", { id });
    try {
      const res = await fetch(`/api/sightings/${encodeURIComponent(row.id)}/check`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "Couldn't check this job.");
      const score = Math.round(Number(json.score) || 0);
      onChecked({ ...row, check_score: score, checked_by: "manual_check", saved: row.saved || Boolean(json.rescued) });
      if (json.rescued) {
        toast.success(`Good match (${score}%). Added to your jobs.`, {
          id,
          action: { label: "Open", onClick: () => router.push(`/jobs/${encodeURIComponent(json.jobId)}`) },
        });
      } else if (json.good) {
        toast.success(`Good match (${score}%). It's already in your jobs.`, { id });
      } else {
        toast.success(`Scored ${score}%. Not a good match.`, { id });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't check this job.", { id });
    } finally {
      setChecking(false);
    }
  };

  const meta = [row.company, row.location, row.query ? `"${row.query}"` : null].filter(Boolean).join(" · ");
  return (
    <li className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        {row.url ? (
          <a
            href={row.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex max-w-full items-center gap-1 text-sm font-semibold text-foreground hover:underline"
          >
            <span className="truncate">{row.title || "Untitled job"}</span>
            <ExternalLink className="size-3 shrink-0 text-muted-foreground" aria-hidden />
          </a>
        ) : (
          <span className="block truncate text-sm font-semibold text-foreground">{row.title || "Untitled job"}</span>
        )}
        {meta && <p className="truncate text-xs text-muted-foreground">{meta}</p>}
        {row.skip_detail && <p className="truncate text-xs text-subtle-foreground">{row.skip_detail}</p>}
      </div>
      {row.check_score !== null ? (
        <div className="flex shrink-0 items-center gap-2">
          {row.saved && (
            <Link href={`/jobs/${encodeURIComponent(row.listing_id)}`} className="text-xs font-semibold text-primary hover:underline">
              Open
            </Link>
          )}
          <ScoreBadge score={row.check_score} />
        </div>
      ) : (
        <Button size="xs" variant="outline" onClick={check} disabled={checking}>
          {checking ? <Spinner className="size-3" /> : null}
          Check this job
        </Button>
      )}
    </li>
  );
}

/** The jobs one run skipped for one reason on one site, 20 at a time. */
export function SkippedJobsList({ runId, source, reason }: { runId: string; source: string; reason: string }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState<Page | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const qs = new URLSearchParams({ run_id: runId, source, reason, page: String(page) });
    fetch(`/api/activity/run/sightings?${qs}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json: Page) => {
        if (!alive) return;
        setData((prev) => (page === 0 || !prev ? json : { ...json, rows: [...prev.rows, ...json.rows] }));
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [runId, source, reason, page]);

  if (failed && !data) return <p className="py-2 text-xs text-muted-foreground">Couldn&apos;t load these jobs.</p>;
  if (!data) {
    return (
      <div className="flex justify-center py-3">
        <Spinner className="size-4 text-primary" />
      </div>
    );
  }
  if (data.rows.length === 0) {
    return <p className="py-2 text-xs text-muted-foreground">These jobs were skipped on an earlier run, so they aren&apos;t listed here.</p>;
  }

  const update = (next: ListedSighting) =>
    setData((d) => (d ? { ...d, rows: d.rows.map((r) => (r.listing_id === next.listing_id ? { ...r, ...next, id: r.id } : r)) } : d));
  return (
    <div>
      <ul className="divide-y divide-border/60">
        {data.rows.map((row) => (
          <SkippedRow key={row.id} row={row} onChecked={update} />
        ))}
      </ul>
      {data.rows.length < data.total && (
        <Button size="xs" variant="ghost" className="mt-1" onClick={() => setPage((p) => p + 1)}>
          Show more ({data.total - data.rows.length} left)
        </Button>
      )}
    </div>
  );
}
