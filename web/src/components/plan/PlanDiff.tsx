"use client";

import { useState, type ReactNode } from "react";
import { FileText, Plus, Star } from "lucide-react";
import { diffText, goalText, planChanges, weightText, type DirectionChange, type FactChange, type LikeChange } from "@/lib/plan/diff";
import type { LikeWeight, SearchPlan } from "@/lib/plan/types";

/**
 * The brief as it will be. With a few changes, they are marked in the text. When most of it is
 * new, marking everything helps nobody: it reads as normal text, with the old one a click away.
 */
export function BriefDiff({ before, after }: { before: string; after: string }) {
  const [showOld, setShowOld] = useState(false);
  const parts = diffText(before, after);
  const count = (kind: string) => parts.filter((p) => p.kind === kind).length;

  if (count("same") < count("added")) {
    return (
      <div className="max-w-prose space-y-3">
        <p className="whitespace-pre-line text-base leading-relaxed text-foreground">{after}</p>
        {before.trim() && (
          <>
            <button
              type="button"
              aria-expanded={showOld}
              onClick={() => setShowOld(!showOld)}
              className="text-sm font-semibold text-primary hover:underline cursor-pointer"
            >
              {showOld ? "Hide the old text" : "Show the old text"}
            </button>
            {showOld && <p className="whitespace-pre-line border-l-2 border-border-strong pl-3 text-sm leading-relaxed text-muted-foreground">{before}</p>}
          </>
        )}
      </div>
    );
  }
  return (
    <p className="max-w-prose whitespace-pre-line text-base leading-relaxed text-foreground">
      {parts.map((part, i) =>
        part.kind === "same" ? (
          <span key={i}>{part.text}</span>
        ) : part.kind === "added" ? (
          <ins key={i} className="rounded bg-success-soft px-0.5 text-success-soft-foreground no-underline">
            {part.text}
          </ins>
        ) : (
          <del key={i} className="rounded px-0.5 text-muted-foreground line-through">
            {part.text}
          </del>
        )
      )}
    </p>
  );
}

const CHIPS = {
  added: { className: "border-success-border bg-success-soft text-success-soft-foreground", label: "New: " },
  removed: { className: "border-transparent bg-muted text-muted-foreground line-through", label: "Gone: " },
  same: { className: "border-border bg-card text-foreground-secondary", label: "" },
};

function Chip({ kind, children }: { kind: keyof typeof CHIPS; children: ReactNode }) {
  const { className, label } = CHIPS[kind];
  return (
    <li className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${className}`}>
      {kind === "added" && <Plus className="size-3 shrink-0" aria-hidden />}
      {label && <span className="sr-only">{label}</span>}
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

const chipList = "flex flex-wrap gap-1.5";

function DirectionCard({ change: { kind, direction: d, was, addedTerms, removedTerms } }: { change: DirectionChange }) {
  if (kind === "removed") {
    return (
      <li className="rounded-xl border border-dashed border-border-strong p-4">
        <p className="break-words text-sm font-semibold text-muted-foreground line-through">{d.name}</p>
        <p className="mt-1 text-sm text-muted-foreground">No longer searched</p>
      </li>
    );
  }
  const notes = [
    was && was.name !== d.name && `Was called ${was.name}.`,
    was && was.priority !== d.priority && `Was ${goalText(was.priority)}.`,
    was && was.enabled !== d.enabled && (d.enabled ? "Now switched on." : "Now switched off."),
    !was && !d.enabled && `A suggestion, switched off for now. ${d.reason}`,
  ].filter(Boolean);
  return (
    <li className={`space-y-3 rounded-xl border p-4 ${d.enabled ? "border-border" : "border-dashed border-border-strong"}`}>
      <div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 break-words text-base font-bold text-foreground">{d.name}</p>
          {!was && <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success-soft-foreground">New</span>}
          <span
            className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold first-letter:uppercase ${
              d.priority === "main" ? "bg-primary-soft text-primary-soft-foreground" : "bg-muted text-foreground-secondary"
            }`}
          >
            {goalText(d.priority)}
          </span>
        </div>
        {notes.length > 0 && <p className="mt-1 text-sm text-muted-foreground">{notes.join(" ")}</p>}
      </div>
      {(d.terms.length > 0 || removedTerms.length > 0) && (
        <ul className={chipList} aria-label="Search words">
          {d.terms.map((t) => (
            // In a new kind of work every word is new: no need to say it for each.
            <Chip key={t} kind={was && addedTerms.includes(t) ? "added" : "same"}>
              {t}
            </Chip>
          ))}
          {removedTerms.map((t) => (
            <Chip key={`gone-${t}`} kind="removed">
              {t}
            </Chip>
          ))}
        </ul>
      )}
    </li>
  );
}

function Fact({ fact: { label, single, added, removed } }: { fact: FactChange }) {
  return (
    <div className="rounded-xl bg-muted/50 p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1.5">
        {single ? (
          <>
            {added.length > 0 && <p className="break-words text-base font-bold text-foreground first-letter:uppercase">{added[0]}</p>}
            {removed.length > 0 && (
              <p className="break-words text-sm text-muted-foreground">
                {added.length > 0 ? "Was" : "No longer"} {removed[0]}
              </p>
            )}
          </>
        ) : (
          <ul className={chipList}>
            {added.map((t) => (
              <Chip key={t} kind="added">
                {t}
              </Chip>
            ))}
            {removed.map((t) => (
              <Chip key={`gone-${t}`} kind="removed">
                {t}
              </Chip>
            ))}
          </ul>
        )}
      </dd>
    </div>
  );
}

function Likes({ weight, changes }: { weight: LikeWeight; changes: LikeChange[] }) {
  if (changes.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        {weight === "important" && <Star className="size-3.5 fill-current text-primary" aria-hidden />}
        {weight === "important" ? "Important, counts double" : "Nice to have"}
      </p>
      <ul className={chipList}>
        {changes.map(({ like, was }) => (
          <Chip key={like.text} kind={was ? "same" : "added"}>
            {like.text}
            {was && ` (was ${weightText(was)})`}
            {like.guessed && (
              <>
                <FileText className="ml-1 inline size-3 align-[-1px]" aria-hidden />
                <span className="sr-only"> (guessed from your resume)</span>
              </>
            )}
          </Chip>
        ))}
      </ul>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </section>
  );
}

const grid = "grid gap-3 sm:grid-cols-2";

/** What differs in the details: kinds of work as cards, facts with their name, wishes as chips. */
export function DetailsDiff({ before, after }: { before: SearchPlan; after: SearchPlan }) {
  const { directions, kept, facts, likes } = planChanges(before, after);
  const goneLikes = likes.filter((l) => l.kind === "removed");
  const liked = (weight: LikeWeight) => likes.filter((l) => l.kind !== "removed" && l.like.weight === weight);
  return (
    <div className="space-y-7">
      {directions.length > 0 && (
        <Part title="Kinds of work">
          <ul className={grid}>
            {directions.map((change) => (
              <DirectionCard key={`${change.kind}-${change.direction.id}`} change={change} />
            ))}
          </ul>
          {kept.length > 0 && <p className="text-sm text-muted-foreground">Stays the same: {kept.map((d) => d.name).join(", ")}.</p>}
        </Part>
      )}
      {facts.length > 0 && (
        <Part title="The details">
          <dl className={grid}>
            {facts.map((fact) => (
              <Fact key={fact.label} fact={fact} />
            ))}
          </dl>
        </Part>
      )}
      {likes.length > 0 && (
        <Part title="What you'd like">
          <Likes weight="important" changes={liked("important")} />
          <Likes weight="nice" changes={liked("nice")} />
          {goneLikes.length > 0 && (
            <ul className={chipList} aria-label="No longer counted">
              {goneLikes.map(({ like }) => (
                <Chip key={like.text} kind="removed">
                  {like.text}
                </Chip>
              ))}
            </ul>
          )}
          {likes.some((l) => l.kind !== "removed" && l.like.guessed) && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <FileText className="size-3 shrink-0" aria-hidden /> Guessed from your resume
            </p>
          )}
        </Part>
      )}
    </div>
  );
}
