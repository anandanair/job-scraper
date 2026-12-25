# Phase 2, part two: find, sort, read, show

> Design agreed 2026-12-25. **No code written yet.** Builds on the finished search plan ([phase-2-search-plan.md](phase-2-search-plan.md)), and wins where that document describes searching, choosing jobs or scoring.
> **To resume:** read this file, confirm the items under [Still to confirm](#still-to-confirm), then start at [Build steps](#build-steps), step 0.

## In short

Shortlisted stops doing one big search a day. While the computer is on, it does a little every hour:

1. **Find:** run a few searches and put every new job in a queue.
2. **Sort:** a fast, almost free AI (Gemini Decision 2) ranks the titles, so the most promising are read first.
3. **Read:** open a few posts.
4. **Check:** the same fast AI compares each post with the plan and resume, and our code turns its answers into the score.
5. **Show:** good matches go on the list, close ones go in a Maybe tab, and the rest stay in the report with a reason.
6. **Explain:** the user's main AI writes why a job fits, only when they open it.

## Why change

The run on 2026-12-24 showed these problems:

- **Good jobs were lost for good.** When the AI is unavailable, word matching decides. It skipped "AI Support Engineer" (an exact search word in the plan) and "System Analyst" (the plan says "Systems Analyst"), and those skips are remembered, so the jobs are never judged again.
- **Jobs that passed were dropped.** 29 passed and 10 were saved. The other 19 aren't kept anywhere.
- **One kind of work took over.** "Solutions Engineer" got 6 of 10 places; SQL and Database, a main goal, got none.
- **The AI limit ran out.** The free plan of the main model allows 20 requests a day, and one run can use 19.
- **LinkedIn slowed us down while searching** (on the 8th search), before any post was opened. So searches must be spread out too, not only reading.

## Decisions

| # | Decision | From |
| :--- | :--- | :--- |
| 1 | The sorter gives every job its score. The main AI only explains, and never changes the score. | User |
| 2 | The main AI's explanation is written when a job is opened, then saved. | User |
| 3 | Close jobs go in a separate **Maybe** tab with the reason. One tap moves a job to the list. They clear out after two weeks. | User |
| 4 | The number per site is a **daily goal of good matches**, not a cap. Every good match found is added, even past the goal. | User |
| 5 | Goals add up to 30 at most across all sites, with at least 1 per switched-on site. Finding fewer is fine. | User |
| 6 | After a site reaches its goal, only its most promising titles are opened. | User |
| 7 | Safety is separate and automatic: about 40 opened LinkedIn posts a day to start with, fewer if LinkedIn pushes back. | User |
| 8 | No scheduled time any more. Jobs are found through the day. | User |
| 9 | No notifications in this work. They are a separate piece later. | User |
| 10 | Setup asks for a free Google key first, then the main AI. Gemini users reuse one key. A small link lets people sort with their main AI instead. | User |
| 11 | Existing users keep working after updating, and see a prompt to add the Google key. | User |
| 12 | The sorter may see the resume and plan, but never the user's name, email, phone, address or personal links. | User |
| 13 | LinkedIn work is spread over the day. Easy sites are done in one go, once a day. | User |
| 14 | An unclear title is never rejected. It only waits longer. | Agreed design |
| 15 | If the sorter is unavailable, jobs wait. Nothing is decided by word matching. | Agreed design |

## What we tested (2026-12-25)

Gemini Decision 2 answers fixed questions (yes/no, pick one, rate on a scale) and writes no text.

| Google's published facts | Value |
| :--- | :--- |
| Free limit | 200 requests a minute, 50,000 tokens a minute, 10,000 requests a day |
| Paid price | $0.10 per million tokens read, nothing for answers |
| Size | up to 1,000 questions and 262,144 tokens per request |
| Status | beta (`v1beta`); no batch or cached requests |
| Free-plan data | may be used to improve Google's products |

**Trial:** 100 already-scored jobs, with a short profile (skills, past titles, years, kinds of work).

- 100 posts took 228 seconds with no failures and about 1,850 tokens each. 100 titles in one request took 0.5 seconds and 7,618 tokens.
- 40 jobs were labelled by Claude against the current plan before seeing the answers: 9 good, 7 maybe, 24 no. All 9 good jobs ranked in the top 10. 22 of the 24 misfits ranked below every good and maybe job.
- Titles alone kept all 9 good jobs and ruled out 28 of the other 31.
- **It missed the pass mark set beforehand** (keep 95% of old 70+ jobs, remove half of the rest): it removed 28%. Those old scores used the user's earlier goals, so they aren't a fair measure of the current plan. On "can you get it" alone, it removed 54%.

**Limits of the trial:** one person, 40 labels, and the labels came from an AI. Step 0 repeats it with the user's own answers.

Sources: [Decisions API](https://ai.google.dev/gemini-api/docs/decisions-api), [Rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [Pricing](https://ai.google.dev/gemini-api/docs/pricing).

## How it works

### The hourly visit

The app already wakes every hour, both on the computer (OS task or desktop app) and on GitHub, mostly to find that it isn't time yet. That wake-up becomes a **visit**. Only one runs at a time.

1. Apply database updates. Stop if the plan isn't approved, data is being moved, or job finding is paused.
2. **Easy sites** (MyCareersFuture, RemoteOK, company pages), on the first visit of the day: find, sort, read and check everything in one go.
3. **LinkedIn searches:** up to 2 search words that haven't run today, up to 3 pages each. The 8 words a day are chosen by today's rotation (`rotation.ts`).
4. **Sort** titles that are new, or were sorted under an older plan.
5. **Read** up to 5 LinkedIn posts, within the daily safety limit, and check each one straight away.
6. Tailor resumes for the best matches, within the existing daily limit. Check for closed jobs once a day.

This is at most about 24 search pages and 40 posts a day on LinkedIn, spread over 8 or more visits. If LinkedIn pushes back, the existing pause (`scraper_cooldowns`) applies, and the next day's limit is halved, then raised step by step after clean days.

"A day" follows the user's time zone (`schedule_timezone`). **Find jobs now** starts a visit at once and uses the same limits.

### Which job is read next

- Highest title score first, with newer jobs ahead when scores are close.
- Turns are shared between kinds of work, 3 for a main goal to 1 for "fine for now", so one kind can't take over.
- After a site's goal is reached, only strong titles are opened.
- About 1 in 10 reads is a random low-ranked title. This replaces the Phase 1 spot check and shows how many good jobs the title sort misses.
- A job not opened after 14 days leaves the queue and is counted as "not opened" in the report.

### Certain no's (free, before any AI)

Only a blocked company, a skill to avoid in the title, or a level the user clearly doesn't want (such as an internship). Everything else is queued.

### The sorter's questions

**Titles**, about 100 per request: "Would this job likely be one of the kinds of work this person wants, at a level they could get?"

**Each post**, one request:

| Question | Answer | Goes into |
| :--- | :--- | :--- |
| Skills covered | scale of 5 | Can you get it (40) |
| Relevant experience | scale of 5 | Can you get it (35) |
| Level fits the person | scale of 3 | Can you get it (15) |
| Same industry or setting | scale of 3 | Can you get it (10) |
| Day-to-day work matches | scale of 4 | What you want (40) |
| Level they want | scale of 3 | What you want (15) |
| Place and work setup | scale of 3 | What you want (15) |
| Each like | yes / no / not said | What you want (20) |
| Kind of work | one of the plan's, or other | Main goal or "fine for now" |
| Each deal-breaker | breaks / unclear / doesn't | Limits |

Company points (10) stay neutral. The weights and `scoring.ts` stay as they are; only where the answers come from changes. Pay is compared in code, and the pay limit isn't sent as a question.

**Good, maybe or no**
- Store the result as a tier. Lists use the tier instead of "50 or more".
- In the trial's simpler formula, good jobs scored 0.71 or more and maybes 0.49 to 0.72. The real cut-offs are set in step 0.
- A job that seems to break a limit goes to Maybe with "May break: ...". The sorter can't quote the post, so it is never thrown away for this. The main AI finds the line when the job is opened.

### When the sorter can't answer

- **Per-minute limit:** wait and go on.
- **Daily limit, bad key or outage:** stop sorting, leave the jobs waiting, and say so in the status and report. Don't retry a spent daily limit until it resets.
- **No Google key:** the main AI answers the same questions, about 40 titles or 5 posts per request, within a daily request limit.

The rest of the app talks to one "sorter" with two versions behind it, so a change in Google's beta touches one file.

### What is sent to the AI

One function builds the text for the sorter and for explanations.

- **Sent:** skills, experience with employers and dates, education, projects, summary, and the plan with its description.
- **Never sent:** name, email, phone, address or location line, personal links. Free text is also searched for the name, email and phone.
- A test fails if any of them gets through, using a made-up resume.
- Today's scoring sends the user's name to the main AI. This fixes that too.
- Setup and Settings say in one line that Google may use free-plan data to improve its products.

Google advises sending only what the questions need, because extra text can lower accuracy. Step 0 therefore compares the full resume with the short profile, and we keep the better one.

## Data

One migration, added to `ALL_MIGRATIONS`, `init.sql` and `MOVE_TABLES`.

**New table `job_queue`:** source, listing id (unique together), title, company, location, link, posted and found dates, search words, kind of work, title score, status, final score, reason, tries, next try, read date, plan version, which sorter.

- Status: `waiting`, `reading`, `good`, `maybe`, `no`, `not_opened`, `closed`, `failed`.
- A visit claims a row before reading it, so two computers on one database never read the same job.
- The daily LinkedIn limit is counted from read dates in this table, across all installs.

**Changed**
- `jobs.match_tier`: `good` or `maybe`. Empty for older jobs, which keep today's rules. Maybe jobs are real job rows, so the job page works for them; every list and count must leave them out.
- `app_settings`: which sorter, the sorter key (hidden like the main key; empty means reuse the Gemini key), and the daily goals.
- `job_sightings` stays as the history behind the report.
- `automation_runs` keeps only 100 rows, about 4 days of hourly visits. A visit that did nothing isn't stored, and the report is shown per day.
- `schedule_hour` and `schedule_minute` stay in the database for older installs but are no longer used.

## Screens

- **Jobs:** a Maybe tab with the reason on each job, and "Add to my list".
- **Status line:** "42 jobs waiting, 6 good matches today, next check around 3 PM".
- **Job page:** score and yes/no answers at once; the explanation appears when the main AI finishes. If its limit is spent, the page says so and offers Try again.
- **Report, per day:** found, waiting, opened, good, maybe and not a fit, by site and by kind of work, with reasons and "Add anyway". It says plainly when the AI or a site wasn't available.
- **Settings:** daily goals per site with a shared total of 30, and the sorter key. The daily time picker goes away. Where it runs (this computer, GitHub, or only when I ask) stays.
- **Setup:** "Connect Google AI" → "Choose your main AI" (or "Use Gemini for this too") → resume → plan. The schedule line becomes "Finds jobs through the day while this computer is on".

## What goes away

- `linkedin-triage.ts` and the scoring in `title-relevance.ts`, with its software-only word lists. The whole-word helper stays.
- The strictness setting, remembered skips and the separate spot check.
- `NON_TECH_REGEX` in `remote-feeds.ts` and `ats-boards.ts`, and RemoteOK's fixed `engineer`/`dev` tags.
- The separate scoring run (`score-jobs.ts`) and the daily scoring limit.

## Build steps

Each step is one commit or more, with tests, on `feat/search-plan`.

**0. Prove it with the user's own answers.** A script shows about 40 jobs without scores, and the user marks each good, maybe or no. Compare the short profile with the full resume, and set the cut-offs. **Continue only if** no job marked good lands in "no", and at least 80% of the jobs marked no are kept off the list and the Maybe tab.

**1. Sorter.** Shared interface, Google version, main AI version, private-details filter, request pacing, daily-limit handling, key storage and key test.

**2. Queue.** Migration, queue functions (add, claim, finish, expire), and the search half of each site writing to the queue.

**3. Visits.** The hourly visit, reading order, goals, LinkedIn safety limit, "Find jobs now", and the first run after setup.

**4. Scores and explanations.** Sorter answers into `scoring.ts`, tiers, explanation on opening, and rescoring, importing and tailoring using the same sorter.

**5. Screens.** Maybe tab, status line, job page, daily report, Settings and setup. Phone screens too.

**6. Move over and clean up.** GitHub workflows run one visit an hour. Remove the old path. Update the demo data, `memory/context.md` and release notes.

**7. Real use.** Run it for 3 days and check: LinkedIn pauses, good matches per day, good jobs found among the random low-ranked reads, and requests used.

**Tests that matter most:** private details never sent; two visits never read the same job; nothing is dropped when the sorter is down; goals add up to 30 or less; the daily limit counts across installs; Maybe jobs stay out of every list and count; turns are shared between kinds of work.

The user tests the screens by hand. Automated checks stop at typecheck, lint, tests and build.

## Still to confirm

Chosen by Claude to finish the design. Each works as written unless the user changes it.

1. **Dream mode:** company research moves to when a job is opened, and no longer affects the score. Researching every company before scoring would use up the main AI again.
2. **Auto-tailoring** stays on with its daily limit, and runs at the end of a visit instead of at a set time.
3. **Default goals:** 30 shared evenly between the switched-on sites.
4. **Numbers to start with:** 2 searches and 5 posts per LinkedIn visit, 40 posts a day, 14 days in the queue.
5. **Release:** ships together with the search plan as one Phase 2 release.

## Risks

- **Google's beta changes or ends.** The main AI version keeps the app working.
- **LinkedIn may still push back.** 40 posts a day is a guess; the automatic limit and step 7 correct it.
- **Computer rarely on.** Each visit does a fixed small amount, so 2 hours a day means about 10 LinkedIn posts. GitHub is the answer for those users.
- **Older app on the same database** would still do its big daily search. The release notes say to update every install.

## Before merging

- Phase 2 still waits for the baseline (around 2027-01-04) and Phase 0. Steps 2 and 6 already cover Phase 0's non-tech filter item.
- **Check the baseline figure.** The roadmap says 19% of jobs scored 50 or more. In the backup from 2026-12-21, 73% of 732 scored jobs were 50 or more, and 19% were 70 or more.
