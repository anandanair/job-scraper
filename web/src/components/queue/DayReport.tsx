"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { RUN_SHEET_CLASS, RunNotes } from "@/components/activity/RunParts";
import { ScoreBadge, Spinner } from "@/components/setup/FirstRunParts";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { problemText, statusParts, type QueueStatusInfo } from "@/lib/queue/status-text";
import type { DayCounts, DayReport as Report, ReportList, ReportRow } from "@/lib/queue/report";

/** What one day brought: what was found and read, and the jobs that were left out. */
export default function DayReport({
  open,
  onClose,
  status = null,
  running = false,
}: {
  open: boolean;
  onClose: () => void;
  /** What waits and what comes next, when the caller knows it. */
  status?: QueueStatusInfo | null;
  running?: boolean;
}) {
  const [back, setBack] = useState(0);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        onClose();
        setBack(0);
      }}
    >
      <SheetContent side="right" className={RUN_SHEET_CLASS}>
        {open && <DayBody key={back} back={back} onBack={setBack} now={back === 0 && status ? <NowLine status={status} running={running} /> : null} />}
      </SheetContent>
    </Sheet>
  );
}

function dayName(day: string, back: number): string {
  if (back === 0) return "Today";
  if (back === 1) return "Yesterday";
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
}

const TILES: { key: keyof DayCounts; label: string }[] = [
  { key: "found", label: "New jobs found" },
  { key: "opened", label: "Pages opened" },
  { key: "good", label: "Good matches" },
  { key: "maybe", label: "Maybe" },
  { key: "no", label: "Not a fit" },
  { key: "closed", label: "Closed already" },
];

/** What waits and what comes next, or what is wrong and where to fix it. */
function NowLine({ status, running }: { status: QueueStatusInfo; running: boolean }) {
  const { problem } = status;
  if (!problem || running) return <p className="text-xs text-muted-foreground max-md:text-sm">{statusParts(status, { running }).join(" · ")}</p>;
  const text = problemText(problem);
  return (
    <div className="flex items-start gap-2 rounded-2xl border border-warning-border bg-warning-soft px-3.5 py-2.5 text-sm text-warning-soft-foreground">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <p className="min-w-0 flex-1 text-pretty">{text.charAt(0).toUpperCase() + text.slice(1)}.</p>
      {problem.href && (
        <Link href={problem.href} className="shrink-0 font-semibold text-primary hover:underline">
          {problem.kind === "plan" ? "Review it" : "Open AI settings"}
        </Link>
      )}
    </div>
  );
}

function DayBody({ back, onBack, now }: { back: number; onBack: (back: number) => void; now: ReactNode }) {
  const [data, setData] = useState<{ report: Report; days: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/queue/report?back=${back}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((json) => alive && setData(json))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [back]);

  const report = data?.report;
  const step = "inline-flex size-9 items-center justify-center rounded-full border border-border/70 bg-card text-foreground hover:bg-surface-raised disabled:opacity-40 cursor-pointer max-md:size-11";

  return (
    <>
      <SheetHeader className="border-b border-border/70 px-5 py-4">
        <SheetTitle className="text-base font-semibold">What was found</SheetTitle>
        <SheetDescription className="sr-only">Every job the sites showed, and what became of it.</SheetDescription>
        <div className="mt-2 flex items-center justify-between gap-3">
          <button type="button" onClick={() => onBack(back + 1)} disabled={!data || back + 1 >= data.days} aria-label="The day before" className={step}>
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <p className="text-sm font-semibold text-foreground max-md:text-base" aria-live="polite">
            {report ? dayName(report.day, back) : back === 0 ? "Today" : "…"}
          </p>
          <button type="button" onClick={() => onBack(back - 1)} disabled={back === 0} aria-label="The day after" className={step}>
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </SheetHeader>

      <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5">
        {failed && <p className="py-16 text-center text-sm text-muted-foreground">Couldn&apos;t load this day. Close this and try again.</p>}
        {!failed && !report && (
          <div className="flex justify-center py-16" role="status" aria-label="Loading">
            <Spinner className="size-5 text-primary" />
          </div>
        )}
        {report && (
          <>
            {now}
            <dl className="grid grid-cols-3 gap-2">
              {TILES.map(({ key, label }) => (
                <div key={key} className="rounded-2xl border border-border/70 bg-card px-3 py-2.5">
                  <dt className="text-[11px] font-medium text-muted-foreground max-md:text-xs">{label}</dt>
                  <dd className="mt-0.5 text-lg font-bold tabular-nums text-foreground">{report.counts[key]}</dd>
                </div>
              ))}
            </dl>
            <RunNotes notes={report.problems} />
            {report.counts.failed > 0 && (
              <p className="text-sm text-muted-foreground max-md:text-base">
                {report.counts.failed} {report.counts.failed === 1 ? "job" : "jobs"} couldn&apos;t be read or checked.
              </p>
            )}
            <CountTable title="By job site" rows={report.sites.map((s) => ({ name: s.label, counts: s.counts }))} />
            <CountTable title="By kind of work" rows={report.kinds} />
            {report.test.read > 0 && (
              <p className="text-sm text-muted-foreground text-pretty max-md:text-base">
                As a test, {report.test.read} {report.test.read === 1 ? "job" : "jobs"} with a title that didn&apos;t look right{" "}
                {report.test.read === 1 ? "was" : "were"} read anyway. {report.test.good === 0 ? "None" : report.test.good} of them{" "}
                {report.test.good === 1 ? "was a good match." : "were good matches."}
              </p>
            )}
            <JobList title="Jobs left out" list="left_out" back={back} empty="No job was left out on this day." />
            <JobList title="Not opened" list="waiting" back={back} empty="Every job from this day was opened." />
          </>
        )}
      </div>
    </>
  );
}

const COLUMNS: { key: keyof DayCounts; label: string }[] = [
  { key: "found", label: "Found" },
  { key: "opened", label: "Opened" },
  { key: "good", label: "Good" },
  { key: "maybe", label: "Maybe" },
];

function CountTable({ title, rows }: { title: string; rows: { name: string; counts: DayCounts }[] }) {
  if (rows.length === 0) return null;
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-foreground">{title}</h3>
      <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th scope="col" className="px-3.5 py-2 text-left font-medium">
                <span className="sr-only">{title}</span>
              </th>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col" className="px-2 py-2 text-right font-medium last:pr-3.5">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ name, counts }) => (
              <tr key={name} className="border-t border-border/60">
                <th scope="row" className="px-3.5 py-2 text-left font-medium text-foreground-secondary">
                  {name}
                </th>
                {COLUMNS.map((c) => (
                  <td key={c.key} className="px-2 py-2 text-right tabular-nums text-foreground last:pr-3.5">
                    {counts[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Jobs of one day, 20 at a time. Loads when it is opened. */
function JobList({ title, list, back, empty }: { title: string; list: ReportList; back: number; empty: string }) {
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ rows: ReportRow[]; total: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch(`/api/queue/report?back=${back}&list=${list}&offset=${offset}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((next: { rows: ReportRow[]; total: number }) => {
        if (!alive) return;
        setFailed(false);
        setData((prev) => {
          const seen = new Set(prev?.rows.map((r) => r.id));
          return offset === 0 || !prev ? next : { total: next.total, rows: [...prev.rows, ...next.rows.filter((r) => !seen.has(r.id))] };
        });
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [open, back, list, offset]);

  const left = data ? data.total - offset - 20 : 0;
  return (
    <section className="rounded-2xl border border-border/70 bg-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-foreground cursor-pointer max-md:text-base"
      >
        {title}
        {data && <span className="font-normal tabular-nums text-muted-foreground">{data.total}</span>}
        <ChevronDown className={`ml-auto size-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="border-t border-border/60 px-4 py-1.5">
          {!data && !failed && (
            <div className="flex justify-center py-3">
              <Spinner className="size-4 text-primary" />
            </div>
          )}
          {failed && <p className="py-2 text-sm text-muted-foreground">Couldn&apos;t load these jobs.</p>}
          {data?.total === 0 && <p className="py-2 text-sm text-muted-foreground">{empty}</p>}
          {data && data.rows.length > 0 && (
            <ul className="divide-y divide-border/60">
              {data.rows.map((row) => (
                <JobLine
                  key={row.id}
                  row={row}
                  onAdded={() => setData((d) => d && { ...d, rows: d.rows.map((r) => (r.id === row.id ? { ...r, onList: true } : r)) })}
                />
              ))}
            </ul>
          )}
          {left > 0 && (
            <Button size="sm" variant="ghost" className="my-1 max-md:h-11" onClick={() => setOffset((o) => o + 20)}>
              Show more ({left} left)
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function JobLine({ row, onAdded }: { row: ReportRow; onAdded: () => void }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const jobHref = `/jobs/${encodeURIComponent(row.listingId)}`;

  const add = async () => {
    setAdding(true);
    try {
      const res = await fetch("/api/queue/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Couldn't add this job. Try again.");
      onAdded();
      toast.success("Added to Matches", { action: { label: "Open", onClick: () => router.push(jobHref) } });
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add this job. Try again.");
    } finally {
      setAdding(false);
    }
  };

  const titleClass = "text-sm font-semibold text-foreground max-md:text-base";
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        {row.url ? (
          <a href={row.url} target="_blank" rel="noreferrer" className={`inline-flex max-w-full items-center gap-1 hover:underline ${titleClass}`}>
            <span className="truncate">{row.title}</span>
            <ExternalLink className="size-3 shrink-0 text-muted-foreground" aria-hidden />
          </a>
        ) : (
          <span className={`block truncate ${titleClass}`}>{row.title}</span>
        )}
        <p className="truncate text-xs text-muted-foreground max-md:text-sm">{[row.company, row.location].filter(Boolean).join(" · ")}</p>
        <p className="text-xs text-foreground-secondary max-md:text-sm">{row.note}</p>
      </div>
      {row.score !== null && <ScoreBadge score={row.score} />}
      {row.onList ? (
        <Link href={jobHref} className="shrink-0 text-xs font-semibold text-primary hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:text-sm">
          Open
        </Link>
      ) : (
        <Button size="sm" variant="outline" className="shrink-0 max-md:h-11" onClick={() => void add()} disabled={adding}>
          {adding && <Spinner className="size-3" />}
          Add anyway
        </Button>
      )}
    </li>
  );
}
