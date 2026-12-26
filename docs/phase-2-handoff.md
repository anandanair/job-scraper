# Phase 2: where we are and what is next

> Written 2026-12-26, after step 6 of the job queue. Start here in a new session.

## Start a new session

Open Claude Code in `D:\dev\JOBS\job-scraper-search-plan` (not in `job-scraper`) and send:

> Read docs/phase-2-handoff.md and continue Phase 2 from there. Start with step 7.

If something looked wrong while trying the app, put that first: "Read docs/phase-2-handoff.md. Before step 7, fix these: …"

## In short

| Part | State |
| :--- | :--- |
| Part one: the search plan (interview, plan screen, versions, one score) | Built |
| Part two: the job queue, steps 0 to 6 | Built 2026-12-26 |
| The screens of steps 4 and 5 | Tried by the user, everything works |
| Trying step 6 by hand | **You, next** |
| Step 7: 3 days of real use | After that |
| Baseline numbers and Phase 0 fixes | Baseline around 2027-01-04, then Phase 0 |
| Merge and release Phase 2 | Last |

All work is committed on `feat/search-plan`. It is not merged, and **the branch was never pushed**: its commits (about 65) are only on this computer. Pushing it to GitHub would keep a backup. The last full check passed: typecheck, lint, 823 tests, app build and worker build.

## What is built

**Part one: the search plan.** The AI interviews the user, sums up what it understood and makes one plan: kinds of work, search words, place, limits, likes, work not wanted, job sites. The user approves it, and every search and score follows it. Changes are shown before and after, and can be undone. Details: [phase-2-search-plan.md](phase-2-search-plan.md).

**Part two: the job queue.** Details, decisions and test results: [phase-2-job-queue.md](phase-2-job-queue.md).

| Step | What it does |
| :--- | :--- |
| 0, 0b | Tested the idea on 40 jobs marked by the user. Plans now ask about unclear kinds of work and hold a list of work not wanted |
| 1 | The fast sorter: Google's small free AI, or the main AI, answers fixed questions about each job |
| 2 | The queue: every job found waits there until it is read, or for 14 days |
| 3 | Visits: a little searching and reading every hour, with a daily limit for LinkedIn |
| 4 | The score comes from the sorter's answers. The main AI explains a job when it is opened. Resumes are made for jobs marked as interested. The hourly task, "Find new jobs" and the first search use visits |
| 5 | Screens: Matches, Interested and Maybe tabs, status line, daily report with "Add anyway", goals per site, the sorter's key, new setup screens, clearer words |
| 6 | GitHub makes the same visit every hour, with unchanged workflow files. The old search, scoring, title filters, spot check and "How we searched" are gone. The demo has Maybe jobs, a queue and daily reports |

## What the user still has to try

In the worktree app (`npm run dev` in `web/`). The database is up to date.

- [ ] Settings → Finding Jobs: "On GitHub" says it needs your data in the cloud. The connect dialog only opens with a Supabase database, so this one can't show it
- [ ] Settings → Demo mode: turn it on, then look at Home (status line and its report), the three Jobs tabs, Analytics and the run history. If the demo was open before, press "Reset sample data" first
- [ ] Your own run history: open a run from before 2026-12-26. It shows its summary and log
- [ ] Find new jobs once

## What is left

### Step 7: 3 days of real use
Check how often LinkedIn slows us down, good matches a day, good jobs among the low-ranked test reads (the daily report shows this), and AI requests used. Look through the jobs left out for good ones. Try plans of made-up people in other kinds of work, such as a nurse and an accountant.

### Before merging
1. Write down the baseline numbers around 2027-01-04, from the daily runs on `main`. Check the "19% good matches" figure, which doesn't fit the backup of 2026-12-21.
2. Then do the Phase 0 fixes in [job-finding-roadmap.md](job-finding-roadmap.md): no made-up posting dates, company names spelled differently, the closed-job check on LinkedIn, and an age label on job cards. The non-tech filter is gone already.
3. Release part one and part two together.
4. After the merge, check one hourly run on GitHub: the workflow "Daily Job Scraper" starts one of its four jobs, and it ends with a line such as "12 new jobs, 5 checked".

### Not in Phase 2
- Learning from the user's marks, and asking new users to mark 10 jobs: Phase 6 of the roadmap.
- Notifications: a separate piece later.

## Known issues

- **LinkedIn slows us down quickly.** On 2026-12-26, after a lot of testing, it did so on the second search page and again on a single post. The app waits or pauses as designed. Step 7 has to show whether the pace is right.
- **Sorting isn't perfect.** The check on 20 new jobs missed both of its rules. The user decided to go on, because the results are better than the old search.
- **Not checked with real data:** the report's good, maybe and "not a fit" counts. The last test search found 30 jobs but read none. Automated tests cover them.
- **Don't change `.github/workflows/scrape_jobs.yml` or `score_jobs.yml`.** Forks can't receive changed workflow files through their daily sync, and it would stop all their updates.

## Rules for the next session

The user's own preferences:
- Plan each step, get it approved, then build it. Commit per part. Don't push or merge without being asked.
- No co-author line and no AI attribution in commits, pull requests or messages.
- Short answers in plain English. Say whether the user has to do anything. One question at a time.
- The user tries the screens by hand. Claude stops at typecheck, lint, tests and builds.
- Don't ask the user to mark jobs, and don't change their search plan.

Safety:
- Work only in this worktree. The other folder, `job-scraper`, collects the baseline.
- Never touch the live Supabase project from this branch.
- Never send the user's name, email, phone, address or links to an AI.
- Test on a copy of the database, and delete the copy afterwards.

Practical:
- Run tests from PowerShell. This runs typecheck, lint and tests together (about a minute): `& .\.shortlisted\check.ps1 ""`. In quotes you can name test files.
- Builds: `npm run build` in `web/`, and `node scripts/build-workers.mjs` in the main folder. One Turbopack warning about file tracing is normal.
- To use a copied database, set `SHORTLISTED_DB_MODE=local` and `SHORTLISTED_DATA_DIR=<folder>`. The data must be in `<folder>/.shortlisted/db`, together with `db-pglite-version`. Anywhere else, the app makes a new empty database without saying so.
- `.shortlisted/` isn't in git. It holds the worktree's database and the helper scripts (`check.ps1`, `step5/check.ts`, `step5/add.ts`), so don't delete it.
