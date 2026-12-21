import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, CloudOff, GitFork, PartyPopper } from "lucide-react";
import { loadWhatsNew } from "@/lib/whats-new/load";
import ReleaseEntry from "@/components/whats-new/ReleaseEntry";
import {
  CheckForUpdatesButton,
  MarkWhatsNewSeen,
  UpdatePanel,
} from "@/components/whats-new/WhatsNewActions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "What's new · Shortlisted" };

const CHANGELOG_URL = "https://github.com/anandanair/shortlisted/blob/main/CHANGELOG.md";

export default async function WhatsNewPage({
  searchParams,
}: {
  searchParams: Promise<{ refresh?: string; updated?: string }>;
}) {
  const { refresh, updated } = await searchParams;
  const data = await loadWhatsNew(refresh === "1");
  const { currentVersion, available, installed, unreleased, installMode, gitDirty } = data;
  const justUpdated = updated === "1";
  const shortVersion = currentVersion.replace(/\.0$/, "");
  const newest = available[0];

  const toc = [
    ...available.map((e) => ({ version: e.version, title: e.title, tag: "New" })),
    ...unreleased.map((e) => ({ version: e.version, title: e.title, tag: "Draft" })),
    ...installed.map((e) => ({
      version: e.version,
      title: e.title,
      tag: e.version === currentVersion ? "Yours" : null,
    })),
  ];

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col px-1 sm:px-3">
      <MarkWhatsNewSeen version={currentVersion} />

      <header className="flex shrink-0 flex-col gap-3 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">What&apos;s new</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            You&apos;re on{" "}
            <span className="font-mono font-semibold text-foreground-secondary">v{currentVersion}</span>
            {newest ? (
              <>
                {" "}
                · <span className="font-medium text-primary">v{newest.version} is ready to install</span>
              </>
            ) : (
              ". Here's what changed in each update."
            )}
          </p>
        </div>
        <Suspense>
          <CheckForUpdatesButton availableCount={available.length} />
        </Suspense>
      </header>

      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-8">
        <div
          className={`grid gap-8 ${toc.length > 1 ? "lg:grid-cols-[minmax(0,1fr)_13rem]" : "max-w-4xl"}`}
          style={{ animation: "var(--animate-card-enter)" }}
        >
          <div className="min-w-0 space-y-10">
            {justUpdated && (
              <section
                className="flex flex-col gap-4 rounded-3xl border border-hero-streak-border bg-linear-to-r from-hero-streak-start via-hero-streak-mid to-hero-streak-end p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
                style={{ animation: "var(--animate-pop-in)" }}
              >
                <div className="flex items-center gap-4">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-streak-soft text-streak">
                    <PartyPopper className="size-6" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold tracking-tight text-foreground">
                      You&apos;re on Shortlisted {shortVersion}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Everything updated, and your jobs and settings are just as you left them. Here&apos;s what changed.
                    </p>
                  </div>
                </div>
                <Link
                  href="/"
                  className="inline-flex h-10 shrink-0 items-center gap-2 self-start rounded-full bg-inverse px-5 text-sm font-semibold text-inverse-foreground transition-colors hover:bg-inverse-hover sm:self-auto"
                >
                  Back to work
                  <ArrowRight className="size-4" />
                </Link>
              </section>
            )}

            {available.length > 0 && (
              <section className="relative overflow-hidden rounded-3xl border border-hero-primary-border bg-linear-to-br from-hero-primary-start via-hero-primary-mid to-hero-primary-end p-5 sm:p-7">
                <div className="mb-4">
                  <div>
                    <p className="text-xs font-semibold text-primary-soft-foreground">Update available</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {available.length === 1
                        ? "Takes about a minute. Your jobs and settings stay as they are."
                        : `${available.length} updates since your version. Installing the newest brings them all.`}
                    </p>
                  </div>
                </div>
                <div className="mb-8">
                  {installMode === "vercel" ? (
                    <Link
                      href="/settings?tab=schedule"
                      className="inline-flex items-center gap-2 rounded-2xl border border-border/70 bg-card/80 px-3.5 py-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <GitFork className="size-4 shrink-0 text-primary" />
                      Sync your fork on GitHub and Vercel installs it for you. Open fork sync
                      <ArrowRight className="size-3.5" />
                    </Link>
                  ) : (
                    <UpdatePanel version={newest!.version} gitDirty={gitDirty} />
                  )}
                </div>
                <div className="space-y-10">
                  {available.map((entry) => (
                    <ReleaseEntry key={entry.version} entry={entry} status="available" />
                  ))}
                </div>
              </section>
            )}

            {unreleased.map((entry) => (
              <ReleaseEntry key={entry.version} entry={entry} status="unreleased" />
            ))}

            {installed.map((entry, i) => (
              <div key={entry.version} className={i > 0 || available.length || unreleased.length ? "border-t border-border/70 pt-10" : ""}>
                <ReleaseEntry
                  entry={entry}
                  status={entry.version === currentVersion ? "current" : "installed"}
                  compact={entry.version !== currentVersion}
                />
              </div>
            ))}

            {toc.length === 0 && (
              <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed border-border px-6 py-14 text-center">
                <CloudOff className="size-6 text-subtle-foreground" />
                <p className="font-semibold text-foreground">No release notes here yet</p>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Notes start with version 3. Earlier changes are in the full changelog.
                </p>
              </div>
            )}

            <a
              href={CHANGELOG_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5 text-sm transition-colors hover:bg-surface-raised"
            >
              <span>
                <span className="font-semibold text-foreground">Earlier versions</span>
                <span className="text-muted-foreground"> · The full changelog on GitHub</span>
              </span>
              <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" />
            </a>
          </div>

          {toc.length > 1 && (
            <nav aria-label="Versions" className="hidden lg:block">
              <div className="sticky top-0 space-y-0.5">
                <p className="px-3 pb-1.5 text-xs font-semibold text-subtle-foreground">Versions</p>
                {toc.map((item) => (
                  <a
                    key={item.version}
                    href={`#v${item.version}`}
                    className="flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-sm transition-colors hover:bg-muted"
                  >
                    <span className="min-w-0">
                      <span className="font-mono text-xs font-semibold tabular-nums text-foreground-secondary">
                        {item.version === "next" ? "Next release" : `v${item.version}`}
                      </span>
                      {item.title && (
                        <span className="block truncate text-xs text-muted-foreground">{item.title}</span>
                      )}
                    </span>
                    {item.tag && (
                      <span className="shrink-0 rounded-full bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold text-primary-soft-foreground">
                        {item.tag}
                      </span>
                    )}
                  </a>
                ))}
              </div>
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
