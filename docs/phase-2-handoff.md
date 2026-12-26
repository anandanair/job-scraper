# Phase 2: where we are and what is next

> Written 2026-12-26, after step 5 of the job queue. Start here in a new session. Update or delete this file when step 6 begins.

## Start a new session

Open Claude Code in `D:\dev\JOBS\job-scraper-search-plan` (not in `job-scraper`) and send:

> Read docs/phase-2-handoff.md and continue Phase 2 from there. Start planning step 6.

If something looked wrong while trying the app, put that first: "Read docs/phase-2-handoff.md. Before step 6, fix these: …"

## In short

| Part | State |
| :--- | :--- |
| Part one: the search plan (interview, plan screen, versions, one score) | Built |
| Part two: the job queue, steps 0 to 5 | Built 2026-12-26 |
| Trying the screens of steps 4 and 5 by hand | **You, next** |
| Step 6: GitHub, demo, remove old code | Not started, needs a plan first |
| Step 7: 3 days of real use | After step 6 |
| Baseline numbers and Phase 0 fixes | Baseline around 2027-01-04, then Phase 0 |
| Merge and release Phase 2 | Last |

All work is committed on `feat/search-plan`. It is not merged, and **the branch was never pushed**: its commits (about 50) are only on this computer. Pushing it to GitHub would keep a backup. The last full check passed: typecheck, lint, 870 tests, app build and worker build.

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
| 5 | Screens: Matches and Maybe tabs, status line, daily report with "Add anyway", goals per site, the sorter's key, new setup screens, clearer words |

## What the user still has to try

In the worktree app on port 3000 (`npm run dev` in `web/`). The database is up to date.

**On the computer**
- [ ] Find new jobs: watch the progress, press Stop once. Do this first, because no jobs are waiting yet
- [ ] Jobs: Matches, Interested and Maybe. A thumbs up moves a job to Interested, where its row says "Writing resume" and then "Resume ready". Move a job each way, and press Undo
- [ ] Status line on Home: open the day's report, and press "Add anyway" on a job
- [ ] Open a job that has a score: the explanation appears. Try "Score again" and "Research this company"
- [ ] Mark a job as interested: the button changes at once, and "See it" opens it in Interested with the resume being written
- [ ] Add a job from a link
- [ ] Settings → Finding Jobs: with more than one job site on, a goal stops when all 30 are given out, and the others stay as they are
- [ ] Settings → AI Model: "Test sorting"
- [ ] Home card about a free Google key: either answer removes it
- [ ] Search plan → Plan again: the basics show your languages

**On the phone**
- [ ] The three Jobs tabs, moving a job, the status line and the report

**Setup** (optional): its two AI screens need an empty data folder. Ask Claude to prepare one.

**After the first round (2026-12-26):** the user tried the list and sent nine points. All are fixed. "Ready to apply" is now Interested (decision 26). What to try again: the Interested tab, Find new jobs (time left, and why it stopped), the thumbs up, the goals, the planning screen's buttons, and the whole phone list.

## What is left

### Step 6: move over and clean up
Make a plan and get it approved first. What it has to cover:

- **GitHub runs visits, one an hour.** Today `.github/workflows/scrape_jobs.yml` and `score_jobs.yml` still run the old search and scoring. Look at `check-schedule.ts` and `get-scrape-matrix.ts` too. Forks get new workflow files only when they sync, so older forks must keep working.
- **The GitHub setup dialog** (`Step5GitHub.tsx`) still shows jobs scored a day and the old cost.
- **Words about GitHub** in Settings and setup still say "once a day".
- **Demo:** new data with Maybe jobs, a queue and reports. The status line and its route return nothing in the demo until then.
- **Remove the old search:**
  - `scrape-jobs.ts`, `score-jobs.ts`, `first-run.ts` and their npm scripts and worker entries
  - `linkedin-triage.ts`, the scoring in `title-relevance.ts` (the whole-word helper stays), and the non-tech title filters in `remote-feeds.ts` and `ats-boards.ts`
  - the title filter setting, remembered skips, the spot check, the daily scoring limit, and the "How we searched" view
  - Check each for remaining users first. Old runs in the history must still open.
- **Notes:** `memory/context.md` still describes the old search in places. Update the release notes.

### Step 7: 3 days of real use
Check how often LinkedIn slows us down, good matches a day, good jobs among the low-ranked test reads (the daily report shows this), and AI requests used. Look through the jobs left out for good ones. Try plans of made-up people in other kinds of work, such as a nurse and an accountant.

### Before merging
1. Write down the baseline numbers around 2027-01-04, from the daily runs on `main`. Check the "19% good matches" figure, which doesn't fit the backup of 2026-12-21.
2. Then do the Phase 0 fixes in [job-finding-roadmap.md](job-finding-roadmap.md): no made-up posting dates, company names spelled differently, the closed-job check on LinkedIn, and an age label on job cards. The non-tech filter goes away in step 6.
3. Release part one and part two together.

### Not in Phase 2
- Learning from the user's marks, and asking new users to mark 10 jobs: Phase 6 of the roadmap.
- Notifications: a separate piece later.

## Known issues

- **LinkedIn slows us down quickly.** On 2026-12-26, after a lot of testing, it did so on the second search page and again on a single post. The app waits or pauses as designed. Step 7 has to show whether the pace is right.
- **Sorting isn't perfect.** The check on 20 new jobs missed both of its rules. The user decided to go on, because the results are better than the old search.
- **Not checked with real data:** the report's good, maybe and "not a fit" counts. The last test search found 30 jobs but read none. Automated tests cover them.
- **"Add anyway" when LinkedIn refuses** says "even after we waited", although it doesn't wait there. Small wording fix.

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
