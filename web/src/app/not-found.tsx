import Link from "next/link";
import { Compass } from "lucide-react";
import StatusScreen from "@/components/shared/StatusScreen";

export default function NotFound() {
  return (
    <StatusScreen
      icon={<Compass className="size-6" />}
      title="We couldn't find that page"
      body="The link may be old, or the job may have been removed. Let's get you back on track."
      actions={
        <>
          <Link href="/" className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90">
            Go to Home
          </Link>
          <Link href="/jobs" className="inline-flex h-9 items-center rounded-full border border-border/70 bg-card px-4 text-xs font-semibold text-foreground-secondary hover:bg-surface-raised">
            Browse jobs
          </Link>
        </>
      }
    />
  );
}
