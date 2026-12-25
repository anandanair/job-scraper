# Phase 2 implementation plan: Search Plan v1

> Approved 2026-12-23. Decisions are in [job-finding-roadmap.md](job-finding-roadmap.md) (Phase 2).

> **Part two, 2026-12-25:** [phase-2-job-queue.md](phase-2-job-queue.md) wins wherever this document describes searching, choosing jobs or scoring.

> **Changed 2026-12-24, after testing.** An interview replaces drafting from typed words, and whole before/after suggestions replace the list of edits. The section below wins where the rest of this document says something else.

## The planning interview

Testing showed three problems: suggested changes were hard to follow, the text the user typed never changed (so scoring read text that went against the plan), and "What you'd like" stayed empty.

**Flow:** basics → AI interview → recap → plan → approve.

- **Plan format:** `brief` replaces own words and notes. `likes` (text, about skill/job/company, important or nice, guessed or not) replaces favourite skills and culture. `sanitizePlan` converts plans saved in the old shape.
- **Interview** (`lib/plan/interview/`): stored in `plan_interviews`, at most one open. An answer is saved before the AI is called, so a failure only needs another try. Every step names the revision it was made from, so a second tab can't overwrite a newer answer. Code forces the recap after 20 questions, on "Finish now" and when a question repeats.
- **Conversation** (changed after testing): earlier answers stay on screen as rows, starting with the basics. Back and a click on a row only open the saved answer again; nothing is sent when it stays the same. A changed answer (`change`) drops what came after it and asks on from there, after a confirmation when later answers would go. In a conversation about a change, only answers since the last request can be changed. Each question starts with one sentence about the answer before it (`reaction`), from the same AI call.
- **Leaving:** an answer that isn't sent yet is kept in the browser (`useAnswerDraft`). The AI goes on when the user leaves, and coming back joins the call that is still running (`once` in `service.ts`). "Finish now" counts an answer that was picked but not sent.
- **Making the plan** (`draft.ts`): code copies the basics and the brief in unchanged. A limit without a real answer behind it is dropped, and a like without one is marked as a guess. Without AI, a simple plan is made from the basics and the resume.
- **Changes** (`propose.ts`, `edits.ts`): the AI makes checked edits and rewrites the brief with them, after at most 3 questions. The result is a whole draft next to the active plan. `search_plans.changes` is gone.
- **Hand edits** (`sync.ts`): details changed → the brief follows; brief changed → the details follow; both → the user's edits are protected and what still clashes is named. No AI call when only search words, switches, sites or companies changed.
- **Scoring:** kind of work 40, level 15, place/setup/pay 15, likes 20, company 10. A like counts 1 for yes, 0.7 when it isn't mentioned and 0 for no; important ones count double. A yes or no needs a quote that is really in the post, or in the company research. The weights are first guesses: `scripts/rescore-baseline.ts` reports how often each like was found.

## Context

Today up to 5 job titles drive every search, and what the user wants lives in a separate dream profile that scoring mostly ignores outside dream mode. Only about 19% of scored jobs are good matches. Phase 2 replaces both with one saved **plan**: structured values, custom per user, drafted by AI from their words and resume, reviewed and editable by them. Searching and scoring both read it.


**Decided while re-planning**
- GitHub runs get new code without the user updating, so they keep running on the converted settings until the user opens the updated app. Everyone else pauses until the plan is approved.
- A good match needs a headline of 50+ **and** at least 40 on each part.

**Corrected from the first draft**
- Skip memory must fingerprint the whole plan, not the searches picked for a run. Otherwise rotation changes it daily and every skipped job is judged again.
- Re-scoring a tailored resume (`scoreJobWithResume`) has no preferences today, so it must reuse the stored "want" score and limits.
- The review gate goes in `proxy.ts` with a cookie, like setup. A database check in the root layout would slow every start.
- Most search work doesn't need Phase 0. Only the RemoteOK and company-page files do.
- Phones can approve a plan. They can already edit search settings.

## Design

**Plan** (`src/lib/plan/types.ts`): own words, notes, directions (id, name, priority `main`/`fine`, on/off, reason, search words, RemoteOK tags), locations (a list holding one), job types, seniority, salary floor, languages, work authorization, deal-breakers, avoided tech, blocked companies, favourite skills, culture, dream mode, job sites with reasons, companies.
Staying in `app_settings`: LinkedIn strictness, sort and date posted, MyCareersFuture categories, daily limits, schedule.

**Tables** (one migration):
- `search_plans`: version, status `draft|active|superseded`, origin, plan, proposed changes, resume fingerprint, timestamps. One active row, switched by an `activate_search_plan` function because local mode can't run multi-statement transactions.
- `search_term_runs`: source, term, last run.
- `job_sightings`: add `plan_version` and `direction`. Run rows are pruned to 100, so the version can't live only there.

**Reuse instead of rewriting**
- `loadScraperSettings` (`src/lib/scraper/supabase-utils.ts`) builds its current result shape from the plan. A `planToProfile()` helper returns a `DreamJobProfile`, so title filters, triage and fingerprint inputs keep their signatures.
- `resume_score` = "can you get it", `dream_score` = "is it what you want", `total_score` = headline. Old jobs keep their scores.
- Drafting builds on `src/lib/setup/searchSuggestions.ts` (resume summary, schema, fallback without AI).
- The old settings columns are left untouched as the source for conversion and for going back a version.

## Steps (one commit or more each)

**0. Docs and workspace**
- Replace `docs/phase-2-search-plan.md` with this plan, and update roadmap decisions 9, 11 and 13. Commit with the existing roadmap changes.
- Worktree setup: `npm run install:web`; `web/.env.local` with `SHORTLISTED_DB_MODE=local` and `SHORTLISTED_SKIP_STARTUP_TASKS=1`, so it can't take over the hourly search task; port 3100. That setting skips database updates on start, so run `npm run migrate` by hand.

**1. Plan core** (`src/lib/plan/`: `types`, `validate`, `from-settings`, `to-profile`, `store`)
- Migration in `ALL_MIGRATIONS` + `supabase_setup/init.sql`; both tables in `MOVE_TABLES`.
- `from-settings`: titles become one main direction; dream profile, location, sites and companies carry over; dream mode stays on for dream users.
- `store` returns one of: active, draft, none, **database update pending**, or read error. The last two must never look like "no plan".

**2. Searching**
- `rotation.ts` (pure): up to 8 words per run on LinkedIn and on MyCareersFuture, 3:1 for main over fine, at least one per enabled direction. A direction's first word runs every time, the rest least recently run first.
- Loader adds `allTerms`, a look-back per term, the term-to-direction map and the plan version. RemoteOK, company pages and the fingerprint use `allTerms`.
- `linkedin.ts`: look-back per term, from the date-posted setting up to 7 days; page limit lowered as searches rise, so total requests stay near today's worst case. Mark a term as run only if LinkedIn didn't stop it.
- Title triage prompt (`llm.ts`): add directions and the user's words, and replace the software-only examples so any occupation works.
- `gate.ts`: shared check in scrape, first run, score, tailor and `run-scheduled-pipeline.ts`. No approved plan → pause, with one run-history row a day. In GitHub Actions with no draft yet → use converted settings. The expiry check keeps running.

**3. Scoring**
- `evaluateJobFit` takes the plan and uses one prompt, worded for any occupation. It returns both parts, the matched direction, and broken or unclear limits with a quoted line.
- Want part: direction 40, level 20, work setup and pay 20, company 20 (neutral 14 without dream mode).
- In `scoring.ts`: "fine for now" takes 10 off the want part; a broken limit counts only if its quote is in the posting, otherwise it's unclear; the salary floor is checked in code as now.
- The headline is held at 49 when a limit is broken or either part is under 40. Existing "50 or more" queries and database functions then work unchanged. Old jobs without a want score are exempt.
- Tailoring re-score keeps a resume-only prompt and combines the result with the stored want score and limits. Auto-tailoring needs a good match with "can you get it" at 60+.
- Move the rescore and import routes onto `evaluateScoreableJob`; they duplicate the company lookup today. Remove the `dream_score >= 60` filters in `queries.ts` and `customize-resumes.ts`.

**4. Drafting and changes**
- `draft.ts`: words + resume → plan, with up to 2 suggested directions switched off and unstated items empty. Bad AI output falls back to conversion.
- `propose.ts`: a list of edits with reasons. Accepted ones make a new version; hand edits are never overwritten silently. A changed resume shows "See suggested changes"; no AI call runs by itself.
- Routes under `src/app/api/plan/`: read, save, draft, approve, propose, undo, enter.

**5. Screens**
- `/plan`, "How I'll search for you": directions with their words, limits, job sites, dream mode, advanced options, history with undo. Works on phones; only the content scrolls.
- Review = the same screen with Approve. After approving, offer "Find jobs now" (`/api/job-search`).
- Setup step 4 becomes words → draft → review, then the schedule.
- Gate: `proxy.ts` sends browsers without the plan cookie to `/api/plan/enter`, which checks the database and sets a one-day cookie or redirects to `/plan`. Settings, setup and What's new stay reachable. A pending database update lets the user through to the existing update banner.
- Remove Settings → Job Search and Match Criteria (old links go to `/plan`) and the navbar mode badge. Relabel "Dream fit" and "Resume fit". Show "Breaks a limit" with the quote in `MatchCard`.
- Update the cost estimates in `ScheduleAndLimitsSettings.tsx`, `Step5GitHub.tsx` and `modelCatalog.ts`.

**6. Finish, after rebasing on Phase 0**
- RemoteOK uses the plan's tags instead of `engineer`/`dev`, and drops its tech-only title filters. Company pages match any occupation.
- Analytics and run report grouped by direction. Demo plan in the fixture.
- `memory/context.md`, the settings rule in `AGENTS.md`, progress log, release notes ("daily searches pause until you review your plan").

**7. Compare with the baseline**
- `scripts/rescore-baseline.ts`: scores about 100 baseline jobs from a restored backup with the new rules, and reports old and new good-match rates. It writes nothing to the database.

Steps 0–5 can start now. Merging waits until the baseline is written down (around 2027-01-04) and Phase 0 has landed.

## Risks

- **LinkedIn blocks** from 8 searches instead of 5: request total held near today's, and the budget is one constant.
- **Losing jobs to stricter matching:** the Phase 1 spot check still measures missed good jobs.
- **Older app on the same Supabase project:** it ignores plans and keeps using the old settings. The release notes say to update every install.

## Verification

- Every step: `npm run typecheck`, `npm run lint`, `npm test` (run Vitest from PowerShell).
- Unit tests that matter most:
  - conversion for fast, dream and empty setups
  - rotation split and look-back, and a fingerprint that stays the same across rotated runs
  - gate states, including GitHub, a pending database update and a read error
  - headline rules: part under 40, broken limit, unclear quote, old job, tailored re-score
  - proposals keeping hand edits
  - migration, `activate_search_plan` and data move on PGlite
- End to end in the worktree with a restored backup: `npm run scrape -- --dry-run`, then a real scrape and score. Check plan version and direction on sightings, and that a second run rotates words.
- You test by hand: first open after updating, setup from scratch, editing and undo, proposed changes, and the plan screen on a phone.
- Before merging: `npm run build`, then step 7's comparison.
