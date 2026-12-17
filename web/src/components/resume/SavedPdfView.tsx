"use client";

import { useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { AlertTriangle, Loader2 } from "lucide-react";
import { PAGE_WIDTH_PX } from "@/lib/resume-preview";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

/**
 * The saved PDF exactly as the server builds it (what gets downloaded).
 * Client-only: import with next/dynamic `ssr: false`, since pdfjs needs browser APIs.
 */
export default function SavedPdfView({ url, scale }: { url: string; scale: number }) {
  const [numPages, setNumPages] = useState(0);
  const [error, setError] = useState<string | null>(null);

  if (error) {
    return (
      <div className="max-w-md rounded-2xl border border-danger-border bg-card p-8 text-center shadow-sm">
        <AlertTriangle className="mx-auto mb-3 size-8 text-danger" />
        <p className="text-sm font-semibold text-foreground">Couldn&apos;t load the PDF</p>
        <p className="mt-1 text-xs text-muted-foreground">{error}</p>
      </div>
    );
  }

  return (
    <Document
      file={url}
      onLoadSuccess={({ numPages: n }) => {
        setNumPages(n);
        setError(null);
      }}
      onLoadError={(err) => setError(err.message)}
      loading={
        <div className="flex flex-col items-center gap-2 p-12 text-sm text-muted-foreground">
          <Loader2 className="size-6 animate-spin text-primary" />
          Loading the saved PDF…
        </div>
      }
      className="flex flex-col items-center"
    >
      {Array.from({ length: numPages }, (_, i) => (
        <div key={i} className="mb-8 flex flex-col items-center last:mb-2">
          <div className="light overflow-hidden rounded-xs border border-border-strong/80 bg-card shadow-xl">
            <Page pageNumber={i + 1} width={PAGE_WIDTH_PX * scale} loading={null} />
          </div>
          <span className="mt-2 text-[11px] font-medium text-subtle-foreground">
            Page {i + 1} of {numPages}
          </span>
        </div>
      ))}
    </Document>
  );
}
