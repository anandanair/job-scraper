"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { AppDialog, AppDialogBody, AppDialogHeader } from "@/components/ui/app-dialog";
import { PAGE_WIDTH_PX } from "@/lib/resume-preview";

// pdfjs needs browser APIs, so it's loaded on the client only.
const PdfViewer = dynamic(() => import("@/components/resume/PdfViewer"), { ssr: false, loading: () => null });

/** Shows a PDF as wide as the screen. `url` null means closed. */
export default function PdfSheet({ url, title, onClose }: { url: string | null; title: string; onClose: () => void }) {
  return (
    <AppDialog open={Boolean(url)} onOpenChange={(open) => !open && onClose()} size="xl" className="max-sm:h-[92dvh]">
      <AppDialogHeader title={title} />
      <AppDialogBody padded={false} className="bg-surface-raised/80 p-3">
        {url && <PdfPages key={url} url={url} />}
      </AppDialogBody>
    </AppDialog>
  );
}

function PdfPages({ url }: { url: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [pdf, setPdf] = useState<Uint8Array | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error("pdf"))))
      .then((buffer) => active && setPdf(new Uint8Array(buffer)))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [url]);

  return (
    <div ref={boxRef} className="w-full">
      {failed ? (
        <p className="py-16 text-center text-sm text-muted-foreground">Couldn&apos;t open the PDF. Close this and try again.</p>
      ) : pdf && width > 0 ? (
        <PdfViewer pdfData={pdf} scale={Math.min(1, width / PAGE_WIDTH_PX)} />
      ) : (
        <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="size-5 animate-spin text-primary" aria-hidden /> Opening your PDF...
        </p>
      )}
    </div>
  );
}
