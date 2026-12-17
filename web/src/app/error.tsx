"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCcw, TriangleAlert } from "lucide-react";
import StatusScreen from "@/components/shared/StatusScreen";

/** Shown when a page crashes; keeps the navbar and lets the user try again. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusScreen
      icon={<TriangleAlert className="size-6" />}
      title="Something went wrong"
      body="This page hit a problem while loading. Trying again usually fixes it."
      actions={
        <>
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
          >
            <RotateCcw className="size-3.5" /> Try again
          </button>
          <Link href="/" className="inline-flex h-9 items-center rounded-full border border-border/70 bg-card px-4 text-xs font-semibold text-foreground-secondary hover:bg-surface-raised">
            Go to Home
          </Link>
        </>
      }
    />
  );
}
