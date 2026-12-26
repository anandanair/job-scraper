# Phase 2, part two: find, sort, read, show

> Design agreed 2026-12-25, extended 2026-12-26 (decisions 16 to 21, step 0 result). **Built so far: steps 0 to 6.** The app and GitHub find jobs through visits, every screen shows them, and the old search is gone. Builds on the finished search plan ([phase-2-search-plan.md](phase-2-search-plan.md)), and wins where that document describes searching, choosing jobs or scoring.
> **To resume:** read [phase-2-handoff.md](phase-2-handoff.md) first, then this file, and see [Build steps](#build-steps).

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
| 13 | LinkedIn work is spread over the day. Easy sites are done once a day, on the first visit. | User |
| 14 | An unclear title is never rejected. It only waits longer. | Agreed design |
| 15 | If the sorter is unavailable, jobs wait. Nothing is decided by word matching. | Agreed design |
| 16 | If the main AI disagrees with the sorter about a deal-breaker, the job page shows the exact line from the post. The score and tab stay as they are, and only the user moves the job, with one tap. | User |
| 17 | Resumes are tailored when the user saves a job or marks it as interested, within the daily limit. Nothing is tailored automatically before that. | User |
| 18 | The dream mode switch goes away. Each job page gets a "Research this company" button, and the result is saved for other jobs at that company. Where its 10 points go is decided with the second check (step 4), not to the likes. | User |
| 19 | The plan learns from the user's marks. When there is a clear pattern, the app suggests a change and shows the plan before and after. It never changes the plan by itself. | User |
| 20 | After a new user's first search, the app asks them to mark about 10 jobs, so the plan improves on the first day. | User |
| 21 | The interview asks about kinds of work that can mean different jobs, and the plan has a "Work I don't want" list. | User |
| 22 | Learning from marks (19 and 20) moves to Phase 6. The app keeps saving the marks until then. | User, 2026-12-26 |
| 23 | We go on after the second check, which did not pass, because the results are better than the old search and real use will tell more. See [Second check](#second-check-2026-12-26). | User, 2026-12-26 |
| 24 | Languages come from the resume and are asked with the basics. A job that needs another language goes to Maybe with the reason, not to "no". | User, 2026-12-26 |
| 25 | The Jobs page has three tabs: Ready to apply, Matches (Best matches and New together) and Maybe. | User, 2026-12-26 |
| 26 | "Ready to apply" becomes **Interested**: every job with a thumbs up, marked "Writing resume" or "Resume ready". These jobs leave Matches, so each job is in one tab. Replaces the first tab in 25. | User, 2026-12-26 |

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

## Step 0 result (2026-12-26)

The user marked 40 new jobs: 9 good, 13 maybe, 18 no. 19 of them had been skipped by the old filter. Cut-offs were set beforehand on the 40 jobs from 2026-12-25 (good from 0.70, maybe from 0.49).

| Test | Good jobs that landed in "no" (must be 0) | "No" jobs kept off the list and Maybe (must be 80%) |
| :--- | :--- | :--- |
| Short profile | 0 of 9 | 9 of 18 (50%) |
| Full resume | 0 of 9 | 6 of 18 (33%) |
| Short profile, with one kind of work the user kept refusing marked "not wanted" | 0 of 9 | 15 of 18 (83%) |

**The agreed test did not pass.** The last row does, with the same cut-offs, but the idea came from the user's marks on the same jobs. It needs a check on new jobs before it counts.

- **Better than today's filter.** Of the 29 jobs from the 2026-12-24 run, the old filter saved 10 (4 good, 6 no) and skipped 4 good ones. The sorter would list 12: all 8 good, 2 maybe, 2 no.
- **Titles are enough for the reading order.** All 9 good jobs were in the top 18 of 40 by title.
- **Use the short profile.** It separates better, and takes about 1,700 tokens a post against 7,000.
- **Posts rarely mention likes or the work setup.** 26 of 40 don't state the setup. Most likes aren't mentioned in 32 or more of 40 posts, and the likes score didn't separate good jobs from the rest at all.
- **"Maybe" is hard to predict.** 5 of the 13 landed in "no".
- **LinkedIn answered "slow down" (429)** after 19 posts opened in a row, 12 to 22 seconds apart.
- The private-details check must look only at the text built about the user. Checking the job post too gave a false alarm.

## Second check (2026-12-26)

The user marked 20 new jobs from two real visits: 4 good, 6 maybe, 10 no. The formula and cut-offs were fixed before the jobs were picked.

| Rule | Main AI | Google |
| :--- | :--- | :--- |
| Good jobs that landed in "no" (must be 0) | 1 of 4 | 0 of 4 |
| "No" jobs kept off the list and Maybe (must be 80%) | 4 of 10 | 4 of 10 |

**It did not pass.** The jobs were picked evenly over the scores, so there were more borderline ones than in normal use. Weighted by how often each kind came up, the main AI keeps away about 70%.

- **The list is fine, Maybe is weak.** Of the 7 jobs the main AI put on the list, 3 were good, 3 maybe and 1 no. Of the 6 in Maybe, 5 were no.
- **Two misses came from languages.** The plan had none, so nothing was asked. In a test with one extra question, the main AI wrongly said 2 of 6 jobs needed another language, so this must not hide a job.
- **"Work I don't want" was incomplete.** The brief left out helpdesk and pure developer work, the list did not. Adding both moved "no" jobs kept away from 4 to 5 of 10 (main AI) and from 4 to 6 (Google).
- **Skills are judged unevenly.** Three jobs got the same low skills answer, and the user wanted one of them.
- No more marking for now (the user has no time). Real use in step 7 is the next test.

## How it works

### The hourly visit

The app already wakes every hour, both on the computer (OS task or desktop app) and on GitHub, mostly to find that it isn't time yet. That wake-up becomes a **visit**. Only one runs at a time.

1. Apply database updates. Stop if the plan isn't approved, data is being moved, or job finding is paused.
2. **Easy sites** (MyCareersFuture, RemoteOK, company pages), on the first visit of the day: find and sort until the jobs are ones already known, then read and check the best titles, up to a limit per visit. MyCareersFuture has no page limit today: `fetchCareersFutureJobs` follows every page, 100 results each, for each search word.
3. **LinkedIn searches:** up to 2 search words that haven't run today, up to 3 pages each. When the day is behind, such as on a laptop that was off, up to 4 words. A visit the user asked for takes 2, so that LinkedIn still lets it read. The 8 words a day are chosen by today's rotation (`rotation.ts`).
4. **Sort** titles that are new, or were sorted under an older plan.
5. **Read** up to 5 LinkedIn posts, or 10 when the day is behind, within the daily safety limit, and check each one straight away. LinkedIn answered "slow down" after 19 posts in a row, so 10 isn't proven safe.
6. Tailor resumes that the user asked for but that are still waiting (daily limit reached, or a failed try). Check for closed jobs once a day.

This is at most about 24 search pages and 40 posts a day on LinkedIn, spread over 8 or more visits. If LinkedIn pushes back, the existing pause (`scraper_cooldowns`) applies, and the next day's limit is halved, then raised step by step after clean days.

"A day" follows the user's time zone (`schedule_timezone`). **Find jobs now** starts a visit at once and uses the same limits.

### Which job is read next

- Highest title score first, with newer jobs ahead when scores are close.
- Turns are shared between kinds of work, 3 for a main goal to 1 for "fine for now", so one kind can't take over.
- After a site's goal is reached, only strong titles are opened.
- About 1 in 10 reads is a random low-ranked title. This replaces the Phase 1 spot check and shows how many good jobs the title sort misses.
- A job not opened after 14 days leaves the queue and is counted as "not opened" in the report.
- **A job in the wrong place is never opened** (decided by the user, 2026-12-26). RemoteOK and company pages list jobs from everywhere, so the sorter is asked once per place whether the person can work there. An unclear place is read after equally promising titles in a clear place. Only the plan's place, work setup and work permission are sent.

### Certain no's (free, before any AI)

Only a blocked company, a skill to avoid in the title, or an internship when the plan doesn't include internships. Everything else is queued, also titles such as "VP" and "Director": the user marked a "VP, System Analyst" job as maybe.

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
| Work setup in the post | remote / hybrid / on site / not said; code compares it with the plan | What you want (15) |
| Each like | yes / no / not said | What you want (20) |
| Kind of work | one of the plan's, or other | Main goal or "fine for now" |
| Each deal-breaker | breaks / unclear / doesn't | Limits |

Posts rarely mention likes, so a like that isn't mentioned counts for nothing, neither for nor against, and the job page says "not stated". The 10 company points are shared out over the other four parts in proportion (work 44, likes 22, level 17, setup 17). Pay is compared in code, and the pay limit isn't sent as a question.

**Good, maybe or no**
- One number, the headline score, decides both the percentage and the tab.
- In the trial's simpler formula, good jobs scored 0.71 or more and maybes 0.49 to 0.72. The real cut-offs were set in step 4, one pair for each sorter.
- A job that seems to break a limit goes to Maybe with "May break: ...". The sorter can't quote the post, so it is never thrown away for this. The main AI finds the line when the job is opened. If it shows the sorter was wrong, in either direction, the page says so with the line and offers to move the job. Nothing moves by itself.

### Learning from the user's marks

> Moved to Phase 6 (decision 22), except the interview question, which is built.

**Why:** in step 0, a plan listed "Solutions Engineer" as a main goal, and its owner refused almost every sales-type job with that title. The AI had suggested the word, the interview offered it without saying that it often means pre-sales, and it looked fine on the review screen. Only real jobs showed the problem.

**Two parts**
- **Before the first search** (step 0b): the interview asks when a kind of work can mean different jobs, such as "Solutions Engineer jobs often include sales demos. Do you want those?" Answers go into the plan's new list of work the user doesn't want. Today such answers are only in the brief.
- **After it** (step 5b): the app counts marks per search word and kind of work, in code, without AI.

**What counts as a mark**
- For: added to the list from Maybe, marked interested, saved or applied.
- Against: passed. The existing reasons decide what it says: "Wrong role" counts against the kind of work, "Too senior" and "Too junior" against the level. Location, company, salary and "Already applied" say nothing about the kind of work. No reason counts, but only half.
- Not opened, and jobs the sorter put in "no", aren't marks.

**When it suggests something** (first guesses, checked in step 7)
- Against: at least 5 marks for one search word or kind of work, at least 80% against, and nobody applied to one.
- For: at least 5 marks, at least 80% for. It may suggest more search words of that kind, or making it a main goal.
- One suggestion at a time. An ignored one comes back only after twice as many marks.

**What the user sees:** "You passed on 6 of 6 Solutions Engineer jobs. Stop searching for them?" with the jobs behind it. Accepting opens the existing before/after screen for plan changes, so every change is a version that can be undone. The main AI is called only then, to update the brief.

**First 10 jobs** (new users, after the first search): a short page like the one in step 0, with jobs from every kind of work and also some low-ranked titles. It shows no scores. It can be skipped, and the marks count like any others.

### When the sorter can't answer

- **Per-minute limit:** wait and go on.
- **Daily limit, bad key or outage:** stop sorting, leave the jobs waiting, and say so in the status and report. Don't retry a spent daily limit until it resets.
- **No Google key:** the main AI answers the same questions, about 40 titles or 5 posts per request, within a daily request limit.

The rest of the app talks to one "sorter" with two versions behind it, so a change in Google's beta touches one file.

### What is sent to the AI

One function builds the text for the sorter and for explanations.

- **Sent to the sorter:** the short profile. That is past job titles, years, skills, the work wanted with its search words, level, and work not wanted.
- **Sent for explanations:** also experience with employers and dates, education, projects, summary, and the plan with its description.
- **Never sent:** name, email, phone, address or location line, personal links. Free text is also searched for the name, email and phone.
- A test fails if any of them gets through, using a made-up resume.
- Today's scoring sends the user's name to the main AI. This fixes that too.
- Setup and Settings say in one line that Google may use free-plan data to improve its products.

Google advises sending only what the questions need, because extra text can lower accuracy. Step 0 compared the full resume with the short profile, and the short one was better.

## Data

Each step adds its own migration to `ALL_MIGRATIONS` and `init.sql`, and new tables to `MOVE_TABLES`.

**New table `job_queue`:** source, listing id (unique together), title, company, location, link, posted and found dates, search words, kind of work, title score, status, final score, reason, tries, next try, read date, plan version, which sorter.

- The post text is kept for 14 days, so a changed plan can check posts again without opening LinkedIn.
- Status: `waiting`, `reading`, `good`, `maybe`, `no`, `not_opened`, `closed`, `failed`.
- A visit claims a row before reading it, so two computers on one database never read the same job.
- The daily LinkedIn limit is counted from read dates in this table, across all installs.

**New table `plan_hints`:** what the pattern is about (search word or kind of work), for or against, marks when it was shown, status (`shown`, `accepted`, `ignored`), dates.

**Changed**
- The plan gets `avoidWork`: short phrases for work the user doesn't want, such as "Pre-sales". It is part of the plan's JSON, so it needs no migration. Older plans start with an empty list. The sorter and the title question read it.
- `job_queue` keeps the search word and kind of work, which learning needs.
- Maybe jobs are real job rows with `jobs.job_state = 'maybe'`, `maybe_reason` and `moved_to_list_at`. This replaced the planned `match_tier` column: every list and count already asks for `job_state = 'new'`, so Maybe jobs stay out of them, also in older versions on the same database.
- `app_settings`: which sorter, the sorter key (hidden like the main key; empty means reuse the Gemini key), and the daily goals.
- `job_sightings` is no longer written or read. It stays for older versions on the same database.
- `automation_runs` keeps only 100 rows, about 4 days of hourly visits. A visit that did nothing isn't stored, and the report is shown per day.
- `schedule_hour` and `schedule_minute` stay in the database for older installs but are no longer used.

## Screens

- **Jobs:** three tabs, Matches (to decide), Interested (thumbs up, with how the resume is coming along) and Maybe. A job is in one tab only. Maybe shows the reason on each job, when it leaves, and "Add to Matches". Asking for a resume by hand also marks the job as interested.
- **Report button** on Home and Jobs. It says something only when the user has to act, such as "Check your AI key". The report itself starts with "12 promising jobs waiting, next check around 3 PM" (until 2026-12-27 this was a line on the page; the user found it too much text). It counts promising titles only: up to 240 LinkedIn listings a day come in and 40 are opened, so the whole queue would only grow.
- **Job page:** score and yes/no answers at once; the explanation appears when the main AI finishes. If its limit is spent, the page says so and offers Try again. When it disagrees about a deal-breaker: the line from the post, and "Move to Maybe" or "Add to Matches". Also a "Research this company" button.
- **Plan suggestions:** one card at a time, on Jobs and on the plan page: the pattern, the jobs behind it, "See the change" and "Not now".
- **First 10 jobs:** one job at a time with Good, Maybe and No, and Skip.
- **Report, per day:** found, waiting, opened, good, maybe and not a fit, by site and by kind of work, with reasons and "Add anyway". It says plainly when the AI or a site wasn't available.
- **Settings:** daily goals per site with a shared total of 30, and the sorter key. The daily time picker goes away. Where it runs (this computer, GitHub, or only when I ask) stays.
- **Setup:** "Connect Google AI" → "Choose your main AI" (or "Use Gemini for this too") → resume → plan. The schedule line becomes "Finds jobs through the day while this computer is on".

## What goes away

- `linkedin-triage.ts` and the scoring in `title-relevance.ts`, with its software-only word lists. The whole-word helper stays.
- The strictness setting, remembered skips and the separate spot check.
- `NON_TECH_REGEX` in `remote-feeds.ts` and `ats-boards.ts`, and RemoteOK's fixed `engineer`/`dev` tags.
- The separate scoring run (`score-jobs.ts`) and the daily scoring limit.
- The dream mode switch and company research before scoring.
- Tailoring the best matches automatically.

## Build steps

Each step is one commit or more, with tests, on `feat/search-plan`.

**0. Prove it with the user's own answers.** A script shows about 40 jobs without scores, and the user marks each good, maybe or no. Compare the short profile with the full resume, and set the cut-offs. **Continue only if** no job marked good lands in "no", and at least 80% of the jobs marked no are kept off the list and the Maybe tab.

*Done 2026-12-26: see [Step 0 result](#step-0-result-2026-12-26). One of the two rules failed. We go on because the cause was the plan and not the sorter, with a second check in step 4.*

**0b. Clearer plans.** The interview's question about unclear kinds of work, and "Work I don't want" in the plan: format, interview, drafting, changes, the plan screen, and today's scoring.

**1. Sorter.** Shared interface, Google version, main AI version, private-details filter, request pacing, daily-limit handling, key storage and key test.

*Built 2026-12-26 in `web/src/lib/sorter/`.*
- *Google version, on the same 40 marked jobs with "no pre-sales" in the plan and all questions asked: 0 of 9 good jobs in "no", 15 of 18 "no" jobs kept away. These are the jobs the idea came from, so the check on new jobs in step 4 still counts.*
- *Six extra words in one answer option were enough to push a good job into "no". The tested wording is back.*
- *With the user's own plan after asking for "no pre-sales or sales engineering jobs", on the same jobs and cut-offs: Google 0 of 9 good jobs in "no" and 13 of 18 "no" jobs kept away; the main AI version (DeepSeek V4.1 Flash on Fireworks) 0 of 9 and 12 of 18. That plan doesn't list general helpdesk or pure developer work as not wanted; the run with 15 of 18 did.*
- *The main AI version needs room for thinking on top of its answer. Without it, DeepSeek returned nothing. With Gemini 4 Hydrogen on the free plan, posts timed out or Gemini was overloaded (503).*

**2. Queue.** Migration, queue functions (add, claim, finish, expire), and the search half of each site writing to the queue.

*Built 2026-12-26 in `web/src/lib/queue/` (migration `20261226_02_job_queue`). Nothing uses it until step 3.*
- *A job that fails is tried again after about a day, 3 times at most.*
- *A job with the same company and title as one found in the last 14 days is a repeat and isn't queued. On a company's own page another place is another job: Stripe lists "Technical Solutions Engineer" in Singapore and in the US, and the first version of the rule kept only one.*
- *Company pages are stored without the text, because they can be huge (Stripe: 721 jobs, 5.5 MB). The text is fetched when a job is read. RemoteOK sends its text with the list, so it is stored at once.*
- *How far a search looks: LinkedIn 3 pages, MyCareersFuture the 200 newest, RemoteOK the newest jobs and up to 8 of the plan's tags (30 days back at most). LinkedIn and MyCareersFuture stop at a page with nothing new.*
- *Checked on the real sites with the user's plan: LinkedIn 30 jobs from one search word, MyCareersFuture 20 from two, RemoteOK 169. A second run added nothing.*

**3. Visits.** The hourly visit, reading order, goals and LinkedIn safety limit.

*Built 2026-12-26 in `web/src/lib/queue/` (migration `20261226_03_queue_visits`), started only with `npm run visit` (`--now` ignores the pace, not the limits).*
- *Moved to the end of step 4, all together: the hourly task, "Find jobs now", the first run after setup, run history, tailoring and the daily check for closed jobs. Good jobs can only reach the list once they have a score, and the user's check on new jobs comes first.*
- *Pace: LinkedIn's work is due bit by bit until 4 PM local time. A computer that is always on opens 5 posts about every second hour, and one that was off opens 10 per visit. Without this, all 40 would be opened before 8 AM.*
- *Easy sites: 10 posts per site and visit, 40 a day.*
- *Title cut-offs, from the 40 marked jobs: "promising" from 0.40 (all 9 good jobs), "strong" from 0.70 (8 of 9).*
- *Place question, tested on about 80 places for four made-up people (Singapore remote, Leeds on site, Chicago office, Berlin hybrid): with Google, every place that fits scored 0.76 or more and every wrong one 0.22 or less. The main AI separated them just as well. The first wording ruled out suburbs; "or by traveling there each day" fixed that. Below 0.3 is never opened, below 0.6 is unclear.*
- *After a "slow down" that clears within 8 minutes, the visit still leaves LinkedIn alone until the next one.*
- *First real visit (asked for with `--now`, the user's plan plus RemoteOK and Stripe's page): 974 jobs queued, 752 of them in the wrong place and never opened. LinkedIn said "slow down" after 12 search pages and 2 posts, went on after one minute, and the visit left it alone as planned. So searches and posts count together, and 4 words plus 10 posts in one visit may be too much. Step 7 has to watch this.*
- *That visit also changed two rules: a promising title in an unclear place ("Asia") now goes before weak titles, and "N/A" counts as no place.*
- *Good, maybe or no uses step 0's simple formula. The sorter's answers are stored, so step 4 can work out the full score without asking again.*

**4. Scores and explanations.** Sorter answers into `scoring.ts`, tiers, explanation on opening, tailoring on interest, the company research button, and rescoring, importing and tailoring using the same sorter. **Before this goes live**, the user marks about 20 new jobs with the cut-offs fixed beforehand. The two rules from step 0 must both pass.

*Built 2026-12-26. The check did not pass; we go on for the reasons in [Second check](#second-check-2026-12-26).*
- *The full score (`scoring/from-answers.ts`) replaced the simple formula. On the first 40 marked jobs, asked again with that day's plan, it told good jobs from the rest slightly better (0.95 against 0.93 for the main AI, where 1.0 is perfect).*
- *Cut-offs from those 40 jobs: main AI good from 70 and maybe from 60 (0 of 9 good jobs lost, 15 of 18 "no" jobs kept away); Google 65 and 56 (0 of 9 lost, 16 of 18 kept away). They were chosen on the same jobs, so only the check on new jobs counts.*
- *Moving a job to the list is the user's choice only: marking it interested, applying or tailoring. After a plan change, only maybe jobs the user hasn't touched are checked again.*
- *Explanations are written when a job has been open for about a second. They never change the score or the tab.*
- *The resume text for the main AI no longer has the user's name.*
- *"Score again", importing, "Check this job" and the older scripts use the sorter too. An imported job always goes on the list.*
- *Jobs in a clearly wrong place are never opened (step 3), so they can't count as good.*

*The switch-over, also built 2026-12-26:*
- *The hourly task, "Find new jobs" and the first search after setup run visits. The names of the task and its script stayed the same, so installed apps keep working after an update.*
- *After a visit, resumes are tailored only when a job marked as interested is waiting and the daily limit allows it (six hours' wait after a failure). Older jobs are checked once a day, without LinkedIn on a day it told us to slow down.*
- *The first search takes 2 search words and 5 posts per site. The visit after it leaves LinkedIn alone when other sites are on, because a second round straight away could halve the next day's limit.*
- *The run history has "Looked for jobs": new, checked, good and maybe, and what each site gave. An hourly visit that did nothing isn't stored, unless it has a problem the last visit of that day didn't report.*
- *Real run on a copy of the user's data through the hourly script: 21 jobs checked in under 4 minutes, 0 good and 1 maybe, because the most promising ones had been read earlier. LinkedIn said "slow down" on the first post, so the visit read one and stopped. Two attempts to start another visit meanwhile were refused.*

**5. Screens.** Maybe tab, status line, job page, daily report, Settings and setup. Phone screens too.

*Built 2026-12-26 (migration `20261226_05_maybe_since`). The user still has to try the screens.*
- *Matches shows every job on the list, best first. Old links to New and Best matches open it. "Add to Matches" only moves a job; "Move to Maybe" gives it a full 14 days. Both have Undo, and a visit never moves such a job back.*
- *When the main AI sees a limit differently, the job page shows the line from the post and the button to move the job.*
- *Status line on Home and Jobs. The daily report goes back 14 days, by site and by kind of work, with the jobs left out and "Add anyway". If the post's text isn't saved, the page is opened first, and that counts toward the site's daily limit.*
- *Goals are kept in `max_jobs_per_search` as `goal_<site>`. Sites without a choice share what is left of the 30. A slider stops when the 30 are given out and never moves another one (changed after the user's test).*
- *The user's test on 2026-12-26: a visit with 4 words found 109 jobs and read none, because LinkedIn slowed us down on the fourth word. Visits the user asks for now search 2 words, and a visit that stops early says why. The time left is worked out from the pauses (`eta.ts`).*
- *After "Interested", the job page shows that the resume is being written, that it didn't work, or that today's limit is reached (`resume-status` route, kept in memory).*
- *Phone: the link now passes on Next's live updates while developing. Without them no page could be clicked. A phone that lands on setup is told to finish it on the computer.*
- *"Schedule & Limits" is now "Finding Jobs". The time picker, jobs scored a day and limits per site are gone from the screen.*
- *The cost estimate counts explanations (8 a day), resumes, and sorting only when the main AI does it.*
- *The Google key for sorting has its own card under AI Model. People without one see a card on Home once: add a free key, or keep the main AI.*
- *Setup asks for the Google key, tests it at once and saves it, then asks for the main AI. That key also works for Gemini as the main AI, in setup and in Settings, and is never used for another service. After "Sort with my main AI instead", choosing Gemini still uses Google's free sorter, because the key is the same.*
- *New users on a free plan start with 2 resumes a day instead of 4, so that explanations and resumes fit in Gemini's 20 free requests.*
- *A first search with only Maybe jobs says so and opens the Maybe tab.*

**5b. Learning.** Moved to [Phase 6](job-finding-roadmap.md) on 2026-12-26 (decision 22): counting marks, suggestions, and the first 10 jobs for new users.

**6. Move over and clean up.** GitHub workflows run one visit an hour. Remove the old path. Update the demo data, `memory/context.md` and release notes.

*Built 2026-12-26.*
- *The workflow files are unchanged. A fork's daily sync isn't allowed to change them, so a new version would stop the updates of every fork. Their commands do something else now: `check-schedule` decides whether to look, `get-scrape-matrix` starts one of the four jobs, and that job makes the visit for every site. `npm run score` does nothing.*
- *GitHub skips the hour when Settings says this computer or "only when I ask", when the plan isn't approved, or when another visit is running. "Run workflow" on GitHub's page always runs.*
- *About 7,300 lines of old code are gone, with "How we searched" and "Check this job". Old runs still open with their summary and log. The database columns and functions stay for older versions.*
- *"How your searches did" in Analytics counts from `job_queue`. The new search never filled `job_sightings`, so the card would have been empty after 30 days.*
- *The demo has 12 Maybe jobs, two weeks of queue rows, and visits that agree with the daily reports. "Add anyway" stays off there.*
- *Checked on a copy of the user's database, without LinkedIn: `check-schedule` said yes, one visit found 164 new jobs and checked 10 (3 good, 5 maybe), and with "this computer" chosen the hour was skipped. A real run on GitHub can only be checked after the merge.*

**7. Real use.** *Skipped before the release: on 2026-12-27 the user decided to release first and test it in daily use.* What to watch then: LinkedIn pauses, good matches per day, good jobs found among the random low-ranked reads, and requests used. Also look through the jobs in "no" for good ones, and try plans of made-up people in other kinds of work, such as a nurse and an accountant.

*Made-up people, 2026-12-27.* A nurse and an accountant, each with an AI-made plan, three visits and only MyCareersFuture on. The main AI wrote the plans, Google's small AI sorted.

| | Found | Read | Good | Maybe | No |
| :--- | ---: | ---: | ---: | ---: | ---: |
| Nurse (no night shifts, no aesthetic clinics) | 383 | 30 | 23 | 7 | 0 |
| Accountant (no audit, tax or sales) | 706 | 30 | 19 | 9 | 2 |

All good ones are the right kind of work: home care, clinic and nursing home nurses, and accountants and assistant finance managers. Maybe held the night shifts and the jobs that pay too little. The only two in "no" were sales jobs, read as random low-ranked picks. Aesthetic clinics, therapists and sales jobs were at the bottom of the waiting list. So sorting works outside software too.

**Tests that matter most:** private details never sent; two visits never read the same job; nothing is dropped when the sorter is down; goals add up to 30 or less; the daily limit counts across installs; Maybe jobs stay out of every list and count; turns are shared between kinds of work; a pass because of place, pay or company never counts against a kind of work; no suggestion changes the plan without the user.

The user tests the screens by hand. Automated checks stop at typecheck, lint, tests and build.

## Confirmed 2026-12-26

1. **Default goals:** 30 shared evenly between the switched-on sites.
2. **Numbers to start with:** 2 searches and 5 posts per LinkedIn visit (4 and 10 when behind), 40 posts a day, 14 days in the queue.
3. **Release:** ships together with the search plan as one Phase 2 release.
4. The fixes found by checking the design against the code: a page limit for MyCareersFuture, promising titles in the status line, catch-up visits, and checking kept posts again after a plan change. They are worked into the sections above.

## Risks

- **Google's beta changes or ends.** The main AI version keeps the app working.
- **LinkedIn may still push back.** 40 posts a day is a guess; the automatic limit and step 7 correct it.
- **Computer rarely on.** Each visit does a fixed small amount, so 2 hours a day means about 10 LinkedIn posts. GitHub is the answer for those users.
- **Older app on the same database** would still do its big daily search. The release notes say to update every install.

## Before merging

- The baseline is written down in [the roadmap](job-finding-roadmap.md). Phase 0 comes after the release (user, 2026-12-27). Step 6 already did its non-tech filter item.
- **The baseline figure is corrected.** 19% was the share of scored jobs with 70 or more. 72% had 50 or more.
