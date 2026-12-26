# Job finding roadmap

> **Goal:** users find better-matching jobs, and trust that Shortlisted found the best ones.
> **Started:** 2026-12-21. Tick items off as they land. Each phase gets its own grilling and design session before work starts.
> **Background:** [ai-job-search-analysis.md](ai-job-search-analysis.md), [career-ops-analysis.md](career-ops-analysis.md), [career-ops-second-pass.md](career-ops-second-pass.md). References like "S6" or "A3" point to items in those reports.

---

## Why

- Today setup produces up to 5 job titles, and those titles drive every search. RemoteOK uses a fixed list of tech tags, and company boards drop any title that looks non-tech.
- In one real run, **147 of 789 jobs (19%) scored 50 or more**. The other 81% were fetched, stored and AI-scored for nothing.
- We can't tell whether good jobs were missed, because nothing records what was skipped or why.

## Principles

1. **Search wide, read narrow.** Looking at a listing is cheap. Opening the posting and running an AI score is expensive. Only the most promising jobs get the expensive steps.
2. **Measure before changing.** Every job remembers which source and search found it, how far it got, and what happened to it.
3. **The plan is data, not a prompt.** The AI writes and revises the plan. Code runs it.
4. **Sources are data, not code.** One reader we wrote runs every source definition. No user or AI code ever runs.
5. **Learn from the user and from the cloud AI.** Clicks, applies and dismissals, plus the cloud AI's scores, train cheap local decisions.
6. **Free and open.** The only paid part is the user's own AI key. No search APIs, no servers.
7. **Unclear never drops a job.** It gets flagged instead.

## How we'll know it worked

| Measure | Today | Target |
| :--- | :--- | :--- |
| Good-match rate (scored jobs with 70 or more; this said 50 by mistake) | 18% (143 of 800) | 50% or more |
| Missed good jobs (skipped jobs that score 70 or more in the spot check) | unknown | under 5% |
| AI calls per good match | ~5+ | under 2 |
| Good matches per day with a search (70 or more) | about 5 (0 to 13) | up |
| Readable sources for the user's country | 4–5 hard-coded | picked from the index |

**Baseline, 2026-11-10 to 2026-12-23** (one user, the old search, scores from the main AI):

- 989 jobs saved, 800 scored. 579 (72%) got 50 or more and 143 (18%) got 70 or more.
- The last 14 days with a search saved about 24 to 35 jobs each. Jobs with 70 or more per day: 13, 11, 1, 1, 5, 4, 5, 0, 0, 8, 7, 10, 2, 1.
- Listings seen on 12-21, 12-22 and 12-23: 2,729, 112 and 124. Skipped: 2,304, 84 and 82. Saved: 22, 21 and 28.
- Spot check of skipped jobs: 8 read, 4 got 50 or more, 2 got 70 or more. Too few to say how many good jobs were missed.

The new scores come from the sorter, so they can't be compared one to one with these.

---

## Phase 0: Quick fixes (small, lands after the Phase 1 baseline)

Bugs that hurt match quality today. None depend on the bigger work.

- [ ] Stop inventing posting dates (`posted_at || now`). Leave unknown dates empty and handle that in sorting and badges (S6)
- [ ] Greenhouse: use the first-published date if the API gives one, not `updated_at` (S6)
- [ ] `normalizeCompany()` in the duplicate key, so "Acme Pte. Ltd." and "Acme" are one company (S8)
- [ ] LinkedIn closed check: look only at the top card, and confirm the job ID after redirects (S9)
- [ ] Remove the non-tech title filter on company boards (`NON_TECH_REGEX`). It drops jobs for non-tech users
- [ ] "Posted N weeks ago" chip on job cards

**Done when:** no invented dates, no duplicates from company-name spelling, non-tech jobs reach scoring.

## Phase 1: Measure everything (foundation)

Without this, nothing later can be tuned or proven.

- [x] Record where every job came from: source, search query, plan version (empty for now), run ID (plan version column comes with Phase 2)
- [x] Record how far each job got: seen → skipped (and why) → posting read → scored → good match
- [x] Record what the user did: opened, saved, applied, dismissed (with a one-tap reason), interview (interested, applied, passed with a reason; opens are not tracked, decision 5)
- [x] Keep skipped jobs as small "seen" rows (ID, title, company, reason), not full postings
- [x] Per-search and per-source totals for each run: seen, read, scored, good matches
- [x] Spot check: each run, fully score a small random sample of skipped jobs
- [x] Run Report: "How we searched today" funnel, with skip reasons, examples and a "show me these anyway" button (A4)
- [x] Write down baseline numbers for the table above (written down 2026-12-27; full measurements exist for three days only, 2026-12-21 to 2026-12-23)

**Done when:** for any run we can say which searches and sources produced the good matches, and how many good jobs the filters threw away.

**Design decisions (grilled 2026-12-21):**

1. A new `job_sightings` table holds one row per sighting (run, source, query, stage, skip reason). `jobs` stays as it is.
2. Rows are written for every new listing, plus when a known job is found by a search or source that hasn't found it before. Repeats only count in run totals.
3. Skip reasons are fixed codes plus an optional detail (e.g. `seniority`, "Internship role not targeted").
4. Good match = total ≥ 50, Great = ≥ 70, with user actions (applied or saved = yes, Pass = no) shown alongside as the stronger signal.
5. User actions reuse `is_interested`, `status_history` and outcomes, plus optional one-tap Pass reasons. Opens are not tracked.
6. Spot check: 5 skipped jobs per run, spread across skip reasons, and at most a quarter of the daily scoring limit per day (added 2026-12-23). Daily-cap, read-failed and source-stopped skips are never picked.
7. A spot-checked job scoring 50 or more is saved like any job, with a "Rescued by spot check" note, and the miss is logged against the filter. Filters aren't changed until Phase 5.
8. Skipped sightings are kept 90 days, then folded into permanent daily totals. Sightings of saved jobs last as long as the job.
9. Remembered skips are only judged again if the searches, filters or resume changed (a settings fingerprint on each sighting).
10. The funnel and spot-check result go in each run's report. Analytics gets a "How your searches perform" card.
11. Skip reasons expand to their listings, with a link to the posting and a "Check this job" button (read, score, save if good).
12. Everything stays local. An opt-in "Share my search stats" button copies an anonymous summary or opens a pre-filled GitHub issue.
13. Baseline: Phase 1 slice (a) lands first on the feature branch, then about 2 weeks of daily runs on the local database, and only then the Phase 0 commits.
14. Slices: (a) sightings, skip codes, run-report funnel → (b) spot check, rescued jobs, "Check this job" → (c) Pass reasons, Analytics card, share button.

Each phase gets its own branch from `main` and its own PR, and is released when it works (changed 2026-12-23; Phase 1 ships in 3.8.0 from `feat/job-finding`). Changed 2026-12-27: Phase 2 is released first, and Phase 0 follows as a small update. Development uses the local database (a restored copy of real data), so the live Supabase project is never touched by branch migrations.

## Phase 2: Search Plan v1

Replace the 5 fixed titles with a plan built from the resume and what the user says they want.

- [x] Plan format: a brief in plain words, directions (name, priority, search words), one location, job types, seniority, salary floor, languages, work authorization, deal-breakers, likes with a weight, job sites with reasons, dream mode (occupation codes stay empty until Phase 7)
- [x] The AI interviews the user, sums up what it understood and makes the plan from it; a review screen shows everything editable
- [x] Every like is checked in each job post, with the line that shows it
- [ ] Compile the plan into each source's own search terms (LinkedIn keywords and filters, CareersFuture skills, RemoteOK tags)
- [x] One plain term per request, never `OR`. Location goes in the location filter
- [x] Search budget: about 8 searches per source per run, rotating
- [x] One score with two parts, and limits that keep a job out of good matches
- [x] "How I'll search for you" screen: see and edit directions, search words, limits and job sites
- [x] Plan versions saved, with suggested changes shown before and after, change history and undo
- [x] Existing users review a pre-filled draft before daily runs continue
- [x] One-off script: re-score about 100 baseline jobs with the new score
- [ ] Find, sort, read, show: a job queue filled and read through the day, a fast AI that scores every post, daily goals per site, a Maybe tab, and explanations only when a job is opened (design agreed 2026-12-25: [phase-2-job-queue.md](phase-2-job-queue.md))

**Done when:** every run comes from a plan version, and Phase 1 totals are recorded per direction and per search word.

**Design decisions (grilled 2026-12-23; 2, 3, 9, 10 and 12 revised 2026-12-24 after testing; build plan in [phase-2-search-plan.md](phase-2-search-plan.md)):**

1. One plan holds both what the user wants and how to search. Search and scoring both read it.
2. The plan is structured data (the same fields for everyone, different values per user), not a prompt. Its **brief** says in plain words what the user wants. The brief is the main source: the details are filled from it, and scoring reads both.
3. Everyone fills in the same basics first (place, ways of working, job types, lowest pay, permission to work). Then the AI interviews them, one question at a time, and decides what to ask and when it knows enough. The user checks its summary before the plan is made. Limits are never guessed; likes guessed from the resume are marked.
4. The user edits **directions** ("main goal" or "fine for now"), each with its search words underneath. Code turns them into each source's searches.
5. When drafting, the AI may suggest up to 2 extra directions, switched off.
6. One location for now. It is stored so more can be added later without converting existing plans.
7. The plan picks job sites, each with a reason, and the user can switch any off.
8. About 8 searches per source per run, shared by direction priority. The best words run daily, others take turns and look back to their last run.
9. Get hired fast and dream mode as two modes are removed. Every job gets one score with two parts, "can you get it" and "is it what you want". Direction priority nudges the second, and each like counts: the AI answers yes or no with a line from the post, and code works out the points. A good match needs a headline of 50 or more and at least 40 on each part.
10. Dream mode becomes a switch that adds company research to "is it what you want". It starts on for current dream mode users and off for everyone else. If what the employer is like matters to the user while it is off, the app suggests turning it on.
11. A job that clearly breaks a limit is scored, marked out with the quoted line, and kept out of good matches (headline held at 49). Unclear cases are only flagged. Search filters apply where a source supports them, and the existing blacklist and deal-breaker tech rules stay. Free pre-AI rules stay in Phase 5.
12. Later changes (a request or a new resume) are one suggested plan, shown before and after, to apply, correct or discard. The AI asks back only when a request is unclear. The plan in use stays until then. When the user edits the brief or the details by hand, the AI makes the other one follow and never alters their own edit. Every saved plan is a version that can be undone.
13. After updating, a review screen blocks the app and daily runs pause until the plan is approved. A paused run says why. GitHub runs get new code without the user updating, so they keep running on the converted settings until the user opens the updated app. The draft is pre-filled from current titles, settings and resume; if the AI draft fails, current titles and settings alone fill it.
14. Old jobs keep their old scores. A one-off script re-scores about 100 baseline jobs so the good-match rate can be compared.
15. Phase 2 ships as one release, after Phase 0.

**Changed 2026-12-25:** [phase-2-job-queue.md](phase-2-job-queue.md) replaces how jobs are chosen, read and scored. It brings forward Phase 5's cheap check and per-run budget, and replaces the Phase 1 spot check and remembered skips. Decisions 8 (searches per run), 10 (dream mode) and 11 (quoted limits) change with it.

Phase 2 is built on `feat/search-plan` in its own worktree with its own data folder (`SHORTLISTED_DATA_DIR`), so daily baseline runs on `main` stay untouched. It was meant to wait for two weeks of baseline and for Phase 0. On 2026-12-27 the user decided to release it now, and to do Phase 0 afterwards.

## Phase 3: Sources as data (in the app)

- [ ] `JobSource` interface (search, detail, a fixed result shape, unknown values empty), with today's sources moved behind it (S1)
- [ ] A generic reader for source definitions: JSON API, RSS/feed, `JobPosting` structured data, CSS selectors
- [ ] Add Arbeitnow as the first source that is only a definition
- [ ] Source health: flag a source that suddenly returns nothing or broken data, with one probe before calling it broken (S5)
- [ ] Each job records which source definition and version found it

**Done when:** adding a new readable board means adding a definition, not writing code.

## Phase 4: The source index (separate repo)

The index lists **where jobs live**, never the postings themselves. Repo name to decide (e.g. `shortlisted-sources`).

- [ ] Create the repo: README, contribution guide, issue template, data license (CC0 or CC BY)
- [ ] JSON Schema with `schemaVersion`. Each entry has countries, languages, fields (ISCO-08), type, access method, search definition, robots status, maintainers
- [ ] `boards/`: today's sources as the first entries
- [ ] PR checks: schema valid, robots.txt allows reading, a live test search returns results
- [ ] Per-country reviewers (CODEOWNERS)
- [ ] Release workflow publishes `catalog.json`
- [ ] Nightly probe marks broken entries (never deletes them)
- [ ] App: download the catalog weekly, bundle a small snapshot for first run and offline use, accept schema 1.x only
- [ ] The plan picks sources from the catalog by country, field, language and access quality
- [ ] `browser_only` boards (login or no automated reading allowed) appear as one-click search links
- [ ] In the app, "Suggest a job board" opens a pre-filled GitHub issue

**Done when:** a user in a new country gets sources picked from the index, and outsiders can add boards without touching app code.

## Phase 5: Smarter filtering

Spend AI only where it's likely to pay off, for every source.

- [ ] Deal-breakers from the plan as free rules, run before anything else
- [ ] Eligibility checks: work-from-where, language, work authorization per country, each returning pass / flag / out with the quoted evidence (S7, A5)
- [ ] Filter steps for every source: free rules → cheap check → read posting → full AI score, within a per-run budget
- [ ] A short candidate brief (~1 KB) instead of the full resume for cheap checks (B10)
- [ ] Local decision model: a small per-user classifier in TypeScript, trained on cloud AI scores and user actions. It switches on after enough labelled jobs (~150) and explains why it skipped a job
- [ ] Optional: a local model through Ollama (e.g. Gemma 4) for borderline yes/no, if the user has one
- [ ] The spot check (Phase 1) tunes the cutoff so missed good jobs stay under target

**Done when:** good-match rate and AI calls per good match move toward target, and the miss rate stays under 5%.

## Phase 6: Learning loops

> The first part is designed already: suggestions to change the plan, based on the jobs the user marks, and asking new users to mark their first 10 jobs. See [phase-2-job-queue.md](phase-2-job-queue.md#learning-from-the-users-marks). It moved here from Phase 2 on 2026-12-26; the marks are saved from now on.

- [ ] Suggest a plan change when the user's marks show a pattern, and ask new users to mark about 10 jobs
- [ ] Choose searches and sources with a bandit: most of the budget on what works, about 20% on trying new ones
- [ ] Weekly planner review: the AI reads the per-query stats and proposes changes with reasons (add a title, drop a dead search, re-weight a family). The user approves (A3)
- [ ] Mine good matches: new titles become candidate searches, and companies that keep producing good matches get offered for direct board tracking (A6)
- [ ] "More like this" / "less like this" on job cards feed the classifier and the plan
- [ ] Decide which plan changes may apply on their own (e.g. small re-weighting) and which always need approval

**Done when:** the plan improves week over week without the user editing it, and they can see why.

## Phase 7: Wider coverage

- [ ] Employer layer in the index repo: a monthly generator from Common Crawl and the career-ops registry (A1), published as compressed files per country; only a list of fixes and blocked companies lives in git
- [ ] App downloads employer files only for the user's countries, and reads company boards directly
- [ ] Public job banks per country, starting where users are (S2)
- [ ] Occupation codes (ESCO / O*NET / SSOC / ISCO) in the plan and in the searches that support them
- [ ] Agentic board discovery: the AI proposes boards for a country or field, code checks each one (robots.txt, login wall, API/feed/structured data, live search), and the user confirms
- [ ] "Share this board" sends a verified local definition to the index repo
- [ ] Career-page reader: paste any careers URL, read its `JobPosting` data
- [ ] Save-from-browser capture for boards we can't read (A7)
- [ ] Optional bring-your-own web search key (e.g. Brave) for discovering new employers only
- [ ] Rules for open-web fetches: robots.txt check, the page title must match the job, prefer the employer's own copy (S4)

**Done when:** users outside tech and outside Singapore get good matches from sources picked for them.

## Phase 8: Trust and polish

- [ ] Weekly "what we found for you" summary: sources searched, jobs seen, good matches, spot-check result
- [ ] A coverage view per country: which boards are searched, which are links only, which are broken
- [ ] Job card signals: applied here before, posted in N cities, referral search links, employment type from the posting (S10)
- [ ] Check every metric against target and decide what's next

---

## Order and dependencies

```
Phase 1 (a) ─> baseline ─> Phase 0 ─┐
Phase 1 (b, c) ─────────────────────┴─> Phase 2 ─> Phase 3 ─> Phase 4 ─> Phase 7
                 └────────> Phase 5 ─> Phase 6 ─> Phase 8
```

- Phase 1 slice (a) comes first, so about 2 weeks of baseline data can be collected on today's pipeline before Phase 0 changes it.
- Phase 5 needs Phase 1's labels and Phase 2's plan, but not the index.
- Phase 6 needs a few weeks of Phase 1 data.

## Open decisions

- [ ] Index repo name, and whether it's CC0 or CC BY
- [ ] Which plan changes may apply without approval
- [x] Spot-check sample size per run (AI cost compared with confidence): 5 per run, up to a quarter of the daily scoring limit (decision 6)
- [ ] Which countries to seed first
