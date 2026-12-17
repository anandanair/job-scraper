"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AlertTriangle, Minimize2, ZoomIn, ZoomOut } from "lucide-react";
import type { Resume, ResumeThemeConfig } from "@/types";
import { PAGE_WIDTH_PX } from "@/lib/resume-preview";
import { computeAutoFitThemeForOnePage } from "@/lib/resume-sections";
import ResumePreviewCanvas from "./ResumePreviewCanvas";

interface PreviewPaneProps {
  resume: Resume;
  theme: ResumeThemeConfig;
  onThemeChange: (theme: ResumeThemeConfig) => void;
  onPdfReady?: (data: Uint8Array | null) => void;
  /** Page count the resume should stay within (warns above it). */
  targetPages?: number;
  /** Extra controls shown at the right of the toolbar (e.g. Live / Final PDF switch). */
  toolbarExtra?: ReactNode;
  /** Short note under the toolbar row (e.g. "Showing unsaved edits"). */
  note?: ReactNode;
  /** Replace the live preview body; receives the fitted scale. */
  renderBody?: (scale: number) => ReactNode;
  className?: string;
}

/**
 * Live resume preview used by Resume Studio and the tailored resume editor:
 * fits the paper to the panel width, adds zoom, page count and "Fit to 1 page".
 */
export default function PreviewPane({
  resume,
  theme,
  onThemeChange,
  onPdfReady,
  targetPages,
  toolbarExtra,
  note,
  renderBody,
  className = "",
}: PreviewPaneProps) {
  const [zoom, setZoom] = useState(1);
  const [fitScale, setFitScale] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [isSyncing, setIsSyncing] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const scale = Number((fitScale * zoom).toFixed(3));

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const style = getComputedStyle(el);
      const inner = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (inner > 0) setFitScale(Math.min(1.4, Math.max(0.4, inner / PAGE_WIDTH_PX)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const tooLong = targetPages !== undefined && pageCount > targetPages;

  const fitOnePage = () => {
    const res = computeAutoFitThemeForOnePage(theme);
    if (res.changed) {
      onThemeChange(res.nextTheme);
      toast.success("Tightened the layout to fit one page", { description: res.summary });
    } else {
      toast.error(res.summary);
    }
  };

  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-card/80 px-3 py-2 backdrop-blur-sm">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className={`size-2 shrink-0 rounded-full ${isSyncing ? "bg-warning animate-pulse" : "bg-success"}`}
            aria-hidden
          />
          <span className="text-xs font-semibold text-foreground-secondary">
            {isSyncing ? "Updating…" : "Preview"}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
              tooLong
                ? "bg-warning-soft text-warning-soft-foreground"
                : "bg-surface-raised text-muted-foreground"
            }`}
            title={tooLong ? `Aim for ${targetPages} page${targetPages === 1 ? "" : "s"} or fewer` : undefined}
          >
            {tooLong && <AlertTriangle className="size-3" />}
            {pageCount} {pageCount === 1 ? "page" : "pages"}
            {tooLong && <span className="hidden sm:inline">· aim for {targetPages}</span>}
          </span>
          {pageCount > 1 && (
            <button
              type="button"
              onClick={fitOnePage}
              className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card px-2 py-0.5 text-[11px] font-semibold text-foreground-secondary transition-colors hover:bg-surface-raised cursor-pointer"
              title="Tighten margins, spacing and font size to help fit on one page"
            >
              <Minimize2 className="size-3" />
              Fit to 1 page
            </button>
          )}
          {note}
        </div>

        <div className="flex items-center gap-2">
          {toolbarExtra}
          <div className="flex items-center gap-1 rounded-full border border-border/70 bg-card p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(1))))}
              disabled={zoom <= 0.6}
              className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground disabled:opacity-40 cursor-pointer"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="min-w-10 px-1 text-[11px] font-semibold tabular-nums text-foreground-secondary hover:text-foreground cursor-pointer"
              title="Fit to panel"
            >
              {zoom === 1 ? "Fit" : `${Math.round(zoom * 100)}%`}
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(1))))}
              disabled={zoom >= 1.6}
              className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground disabled:opacity-40 cursor-pointer"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div ref={viewportRef} className="flex-1 min-h-0 overflow-auto custom-scrollbar p-4 sm:p-6">
        <div className="mx-auto w-fit">
          {renderBody ? (
            renderBody(scale)
          ) : (
            <ResumePreviewCanvas
              resume={resume}
              theme={theme}
              scale={scale}
              onPageCountChange={setPageCount}
              onSyncingChange={setIsSyncing}
              onPdfReady={onPdfReady}
            />
          )}
        </div>
      </div>
    </div>
  );
}
