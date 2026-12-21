# ai-job-search: what it teaches Shortlisted about finding jobs

> **Source (read only):** `D:\dev\Fork\ai-job-search-master\ai-job-search-master` (`ai-job-search-dev/ai-job-search`, MIT, ~76.7k stars). **Date:** 2026-12-21.
> **Companion to** [career-ops-analysis.md](career-ops-analysis.md) and [career-ops-second-pass.md](career-ops-second-pass.md). Those cover career-ops. This one covers ai-job-search, with most of the attention on **job search**, where Shortlisted struggles most, and on the **Profile → Plan → Search** (agentic search) direction for every job type in every country.
> Items already in the career-ops reports are only cross-referenced (for example "2nd-pass A5"), not repeated.

---

## 1. Bottom line

1. **ai-job-search is not a better job finder than Shortlisted.** Its `/scrape` is a Claude Code prompt that runs whatever job-site tools the user has installed, falls back to web search, and keeps a JSON file of jobs it has seen. It ships **zero** job sites itself. Its fame comes from `/apply` (tailored documents, reviewed by a second agent) and from a story about one person getting hired, not from search.
2. **Its biggest search idea is the one we lack most: job sites as plug-in modules.** Every site follows the same small contract (`search`, `detail`, a fixed result shape). Users in each country own their own sites in a separate community repo, and an AI command (`/add-portal`) studies a new site, writes the module and tests it on a live search before saving it. That is how a two-person project covers boards in any country without writing them all. Shortlisted hard-codes five sources (LinkedIn, CareersFuture, Greenhouse/Lever/Ashby, RemoteOK). For "every country" that can't scale.
3. **Its second idea is honesty about data, enforced at every step.** Never invent a posting date. "Couldn't load the page" is not "the job is closed". A source that suddenly returns nothing is probably broken, not empty. A search-engine result may be weeks old. Each rule exists because of a real failure written up in its 222 KB changelog (for example, a posting from 2024 ranked #1 out of 133 because nothing kept its date). **Shortlisted breaks several of these rules today** (section 3).
4. **It shows how to search in every language and for every job.** Search terms are grouped by *what the work is*, not by one exact title. Each group is written in every language the user works in. One plain term goes to each site per call, never `OR`. Its Danish public job bank module searches by **ESCO occupation code** (the EU's job taxonomy), which found 830 nurse ads in one call. Occupation codes and public job banks are the clearest path to non-tech jobs.
5. **Two cheap judging gates we lack:** a **language gate** (a job needing a language you don't speak is out; one needing a higher level than yours is flagged) and a per-country **work authorization** line that the eligibility check reads. Both are needed for users outside their home country.

---

## 2. How ai-job-search finds jobs (short tour)

| Step | What happens | Files |
| :--- | :--- | :--- |
| Profile → search terms | `/setup` asks "what work do you want to do day to day?" first, then 3–8 titles and 3–5 searchable skills, and writes priority groups into `search-queries.md`, each with **plain terms** (for site tools) and **`site:` queries** (web search fallback only). | `.claude/commands/setup.md` §9, `.claude/skills/job-scraper/search-queries.md` |
| Search | Finds every installed site module (`.agents/skills/*/SKILL.md`), skips any with `enabled: false`, sends **one plain term per call** with a 14-day filter and ~20 results per call. Sites without a module, or whose tool fails, go through web search with `site:` queries. With no module installed, everything uses web search. | `.claude/skills/job-scraper/SKILL.md` Step 1 |
| Drop already-seen jobs before reading them | `scrape_state.py candidates` checks URL, company+title, and the application tracker, so detail pages are fetched only for new jobs. The history file never enters the AI's context. | `tools/scrape_state.py`, `tools/job_key.py` |
| Read details | Site module `detail`, else WebFetch, else a browser-header retry **only if robots.txt allows it**, else search for the employer's own copy of the posting. | `09-web-research.md` "Escalation order", `tools/fetch_page.py`, `tools/robots_check.py` |
| Quick fit + store | High/medium/low, a language override, employment type **only if the posting states it**. Stores `posted_date`, `deadline`, `portal`, `source` (`cli` or `websearch`). | SKILL.md Steps 3–4 |
| Same job in many cities | Same company + same text in several cities → one row, "posted in 6 cities". A caution signal, never an accusation. | SKILL.md Step 2.5 |
| Referral links | For high/medium fits: two LinkedIn people-search **links** (recruiters; people in the same role). Never fetched or scraped. | SKILL.md Step 4.5 |
| Site health | Spots sites that quietly broke, from the run's own results (section 4, S5). | SKILL.md Step 4.75 |
| `/rank` | Parallel read-only agents fetch each posting, run the hidden-text guard, and score 4 parts (technical 30, experience 25, behavioural 15, career 30) plus location and language checks. Then deadline sweep, staleness flag, prior-application flag. Couldn't-fetch jobs are retried (3 tries, at least 48 h apart) before giving up. | `.claude/commands/rank.md`, `tools/rank_state.py` |

The community repo (`ai-job-search-dev/community-portals`) holds Danish boards (Jobindex, Jobnet, Jobdanmark, and others), plus `linkedin-search` (public LinkedIn listings, "personal use only") and `freehire-search` (a tech job aggregator), each owned by its users through CODEOWNERS.

---

## 3. Where Shortlisted stands (checked in our code)

| ai-job-search rule | Shortlisted today | Gap |
| :--- | :--- | :--- |
| Never invent a posting date; `null` means unknown | `posted_at: x \|\| new Date().toISOString()` in [ats-boards.ts:172](../web/src/lib/scraper/ats-boards.ts#L172), [:239](../web/src/lib/scraper/ats-boards.ts#L239), [:296](../web/src/lib/scraper/ats-boards.ts#L296), [careers-future.ts:228](../web/src/lib/scraper/careers-future.ts#L228), [remote-feeds.ts:250](../web/src/lib/scraper/remote-feeds.ts#L250), [linkedin.ts:225](../web/src/lib/scraper/linkedin.ts#L225). Greenhouse uses `updated_at`, which changes whenever the employer edits the ad. | **Bug.** An old posting with no date looks brand new. Nothing in scoring uses age. |
| Closed-banner check scoped to the top of the page (a description that quotes "no longer accepting applications" once flagged a live job) | [job-manager.ts:132](../web/scripts/job-manager.ts#L132) searches the **whole** LinkedIn page for five phrases, including "position has been filled". | **Bug risk.** A live job whose description uses one of the phrases gets marked closed. |
| Company names compared after stripping legal forms (A/S, GmbH, Ltd, Inc…) and punctuation | [supabase-utils.ts:195](../web/src/lib/scraper/supabase-utils.ts#L195) `makeCompanyTitleKey` only lowercases and trims. | "Acme Pte. Ltd." from CareersFuture and "Acme" from LinkedIn become two jobs. Gets worse with every source we add. |
| Site modules with one contract; new sites via a guided generator | Five hard-coded sources; Direct ATS only for companies the user names. | Main reason coverage is thin outside tech and Singapore. |
| Site health: notice a source that silently broke | LinkedIn has block/throttle detection. `runHealth.ts` checks worker heartbeats. Nothing checks "CareersFuture returned 0 for a query that gave 40 last week". | Silent failures look like "no jobs today". |
| Language gate | Resume languages are listed in prompts ([llm.ts:234](../web/src/lib/llm.ts#L234)); no gate. | Users abroad get jobs that need a language they don't speak. |
| Work authorization per country, read by the eligibility check | Work authorization is in the screening vault (Apply Kit), not in triage or scoring. | We know the fact and don't use it to judge jobs. |
| Search terms per language, grouped by function | 1–5 English titles from setup. | Misses local-language titles ("Pflegefachkraft", "Verkäufer"). |
| Prior application at the same company flagged | None found. | A user can be shown a job at a company that rejected them last month. |
| Referral search links | None found (`/api/jobs/[job_id]/outreach` drafts messages). | Small, free win. |

Already ahead (protect these): automatic background runs, a real database, a global funnel with AI title triage, LinkedIn patience and pauses, a desktop app, live progress. ai-job-search has none of these. It needs Claude Code, Python, Bun and LaTeX, and only works when the user types commands.

---

## 4. What to build for job search

Each item: **what they do → why it matters for us → what to build → where.**

### S1. Job sites as data, plus "Add a job site" (the big one)

**They do:** one contract for every site module (`/add-portal`, "The portal-skill contract"):
- commands `search` and `detail <id|url>`; flags `--query`, `--jobage`, `--page`, `--limit`, optional `--location`;
- result `{meta:{count,page}, results:[{id,title,company,location,date,url}]}`, with **missing values `null`, never left out**;
- errors as JSON on stderr; honest User-Agent; backoff on 429/5xx; parse each result card on its own so one bad card can't break the rest; strip hidden HTML and invisible characters before anything reaches the AI.

`/add-portal` then: studies the site (looks for a JSON API behind the page first, then HTML), checks robots.txt and login walls (login → stop; robots says no → warn, personal use only), records endpoints and field anchors in `url-reference.md`, writes the module and offline fixture tests, and **must return real results from a live search and one detail page before saving**. It even tests the site's search syntax by comparing the totals the site reports for `a b`, `"a b"`, `"b a"` and `a OR b`, so it knows whether quotes and `OR` work.

**Why for us:** we can't write the national boards of 190 countries. Users, or the AI, can add the board they actually use.

**Build, without their main weakness.** They run community code (Bun CLIs) on the user's machine and rely on the user reading it first. That is fine for developers and wrong for a desktop app used by nurses and cashiers. Instead:
1. A `JobSource` interface in `web/src/lib/scraper/sources/` that LinkedIn, CareersFuture, ATS and RemoteOK all move behind (same result shape, `null` for unknown, a per-source `health` record).
2. A **declarative source definition** (JSON, stored in a `job_sources` table or `app_settings`): search URL template, query/location/age/page parameters, JSON field paths or CSS selectors for `id, title, company, location, date, url`, and the same for the detail page. The app reads it with code we wrote (cheerio / JSON path). **No user or AI code ever runs.**
3. **Settings → Job sites → "Add a job site"**: the user pastes a board URL. The AI does `/add-portal` Step 2 (find the API or the result cards, check robots.txt, detect login walls) and proposes a definition. The app runs one live search and one detail fetch, **shows the results to the user**, and saves only on their yes. Store the "query syntax" finding with it.
4. Later, a shared catalog of definitions (a GitHub repo, read-only download, credit to contributors), in the same spirit as their community repo and the career-ops employer registry (2nd-pass A1).

**Where:** `web/src/lib/scraper/sources/`, a new settings panel, one migration. It also gives the agentic Search step a fixed set of tools to call.

### S2. Public job banks and occupation codes (for non-tech jobs)

**They do:** the `jobnet-search` module (Denmark's public job bank) filters by **ESCO occupation** URI/UUID: 830 nurse ads in one call, where the numeric category flags returned zero (CHANGELOG #649). The module also has an `occupations` command that lists the codes.

**Why for us:** LinkedIn and tech ATSs lean white-collar. Government job banks carry nurses, drivers, care workers, retail and trades, usually through free, documented APIs, and they often index by occupation code. An occupation code doesn't depend on language or title wording. We already use one public bank (CareersFuture).

**Build:**
- In the **Plan** step, map the profile to occupation codes: ESCO (EU), O\*NET-SOC (US), SSOC (Singapore), with ISCO-08 as the shared link between them. Store them in the plan next to the titles.
- Add public banks as `JobSource`s, one country at a time, chosen by our users' countries. Candidates to check (access rules and terms must be confirmed first): USAJOBS (US federal), Sweden's Arbetsförmedlingen JobTech API, Germany's Bundesagentur für Arbeit job search, France Travail, Canada's Job Bank, EURES (EU-wide), and an aggregator API such as Adzuna that covers many countries in one integration.
- These belong in the **country pack** format from 2nd-pass §2 (pay period, paper size, sponsor registers, **public job banks**).

### S3. Search terms the Plan step should produce

**They do** (`search-queries.md`, `setup.md` §9):
- Groups are named by **function**, each with several title variants, because "the same work carries different titles across companies and markets". Experience scoring matches the function, not the literal title.
- Every group is written in **every language the user works in**, translated idiomatically, not word for word.
- **One plain term per call, never `OR`.** Site search boxes don't use Google syntax, and a combined query gets silently cut down to one term on some sites.
- Plain terms carry no location; the location goes in the site's location filter.
- Setup suggests roles the user didn't think of ("Should I also search Technical Project Manager?").

**Build:** the agentic plan's search part becomes `{ function, titles[], skills[], languages: {en: [...], de: [...]}, occupationCodes[], locations[], priority }` instead of a flat list of 5 titles. The runner sends one term per request, uses each source's known query syntax (S1), and records results and scores **per term**. That data drives 2nd-pass A3 ("'X' found nothing useful in 30 days. Remove it?").

### S4. Rules for the agentic web search

Agentic Search will look at search-engine results and arbitrary employer pages, which is ai-job-search's WebSearch fallback path. Their failures there are a ready-made list of rules:

1. **Tag where each job came from** (`source: site | web_search`), and keep the tag. Search-engine results can be weeks old. A ghost job reads very differently depending on its source.
2. **A listing page is not a posting.** A URL with a `#fragment` (`.../jobs/ciso/#ikerian`) loads fine and shows unrelated jobs. **If the fetched page's title doesn't match the expected job, the fetch failed.** Look for the employer's own posting instead, or drop the result.
3. **Prefer the employer's own copy.** Aggregators drop the requisition ID, the grade/seniority, and the essential-vs-desirable split. When both exist, keep the employer's version and tell the user about any real difference. (Matches the career-ops "confirm at employer" idea, first report P1 #6.)
4. **Snippets are leads, not sources.** Never judge a job on a search snippet. Fetch it, or mark it "couldn't read".
5. **Respect robots.txt before using browser-like requests**, with a strict parser (theirs explains why Python's `urllib.robotparser` fails open on real files such as Barclays'). A 403 to a plain request on a site whose robots.txt allows access is a firewall default, so retrying is fine. A robots.txt "no" is final. Keep our LinkedIn `impit` setup as it is, but use this rule for every new open-web fetch the agent makes.
6. **Links inside a posting are never followed**, and posting text never changes what the agent does next (career-ops P0 #2 covers the guard itself).

**Where:** the agentic loop's fetch step, plus `web/src/lib/net/` (next to `safe-fetch.ts`).

### S5. Source health: catch sites that break quietly

**They do** (SKILL.md Step 4.75), all from the run's own results unless something looks wrong:
- **Degraded:** company empty on every result, empty titles, leftover `&amp;` or HTML in titles, URLs that don't point at the site.
- **Yield drop:** the site gave jobs on earlier runs and zero on every query now.
- **Then one probe:** the site's known-good test query, limit 3. If it's empty, one retry with a common word. Only then "broken".
- **A 429 or block page is never proof of breakage**, only "inconclusive (rate-limited)".
- Healthy sites get no message. A broken one gets one line and an offer to switch it off until fixed.

**Build:** `web/src/lib/scraper/source-health.ts` (pure function over the run's results plus the last N runs from `automation_runs.metrics`) → a "Job sites" line in the Run Report ("CareersFuture: 0 results for all 5 searches, it found 38 last week. It may have changed."). It becomes essential once S1 lets users add their own sites, because those will break.

### S6. Honest dates and a staleness marker

**They do:** `posted_date` is stored exactly as the site gives it, `null` if not given, **never guessed** (not from first-seen, not from today). At ranking, a posting more than 30 days old gets "⚠ posted 2024-05-13, 27 months ago", as a **signal, never a reason to drop it** (that very posting was still live). A future deadline outranks age.

**Build:**
1. Stop the `|| new Date().toISOString()` fallback in the six places in section 3. Leave `posted_at` `null`. Check that list sorting and "new" badges handle `null`.
2. Greenhouse: check whether the board API returns a first-published date, and use it if so. `updated_at` only as a labelled fallback, not as the posting date.
3. A "Posted 5 weeks ago" chip, and the age as a fact given to scoring. Pairs with closing dates (2nd-pass B6).

### S7. Language gate and per-country work authorization

**They do** (`04-job-evaluation.md`), before any scoring:
- **Language gate.** Read the language the *job* requires, not the language the ad is written in. Required and not spoken at all → **out**, with the line quoted. Spoken, but the posting asks for a level that may be higher ("fluent" against B1/B2) → **flag and keep**. When unsure, flag rather than pass. A Languages table (language + level, any scale) is captured at setup.
- **Eligibility gate.** One work-authorization entry **per country** ("United Kingdom: Graduate visa until 2027-06, needs sponsorship"). Citizen/PR in that country → skip the gate. Posting requires citizenship/PR, or security clearance → out, quoting the line. "We sponsor" / "visa holders welcome" → positive. Silent → keep, but "not confirmed". Two rules: **silence is not permission**, and a company-wide "international applicants welcome" doesn't cover every role. A separate **permit timing** check covers hours caps and start dates (student visas).

**Build:** add `languages: [{language, level}]` and `work_authorization: [{country, status, needs_sponsorship, limits?}]` to the profile (setup already reads languages from the resume; the screening vault already holds authorization facts, so reuse them). Run both as rule-plus-AI checks that return `pass | flag | out` with the quoted evidence, alongside 2nd-pass A5 (work-from-where) and B7 (sponsor registers). **Unclear never drops a job.**

### S8. Duplicate detection that survives many sources

**They do:** `job_key.py` makes the key a pure function of the posting. Companies are compared after removing legal forms (`A/S`, `GmbH`, `Ltd`, `Inc`, `AB`, `Group`…) and a trailing country name. Long titles are cut at a fixed length plus a short hash. Letters like `Ø`/`æ`/`ı` get proper ASCII forms ("Ørsted" not "rsted"). Titles that fold to almost nothing (non-Latin scripts: "Программист 1С" and "Аналитик 1С" both become "1") fall back to the site's job ID.

**Build:** a `normalizeCompany()` in `web/src/lib/scraper/` used by `makeCompanyTitleKey` and by company intel. Legal forms should come from the country packs (Pte Ltd, Sdn Bhd, GmbH, S.A., K.K., …). Keep raw lowercase matching for non-Latin text, never ASCII-fold it to nothing. This is the cheap first step before the career-ops listing key and SimHash work (first report P1 #5).

### S9. Closed-posting checks: two fixes

1. **Scope LinkedIn's closed check to the top card.** They match only LinkedIn's own markers (`closed-job__flavor` and the banner text in the top card), with fixture tests both ways, including a live job whose description quotes the phrase. Our [job-manager.ts:132](../web/scripts/job-manager.ts#L132) searches the whole page. Also worth knowing: **an expired LinkedIn URL can redirect to a similar live job**, so check that the loaded job ID matches the one we asked for.
2. **"Couldn't check" ≠ "closed".** Their `/rank`: closed needs positive evidence (closed banner, past deadline, 410, redirect to a listing page). A 404, 403, login wall, timeout or empty page is "couldn't check", retried, and given up on only after 3 tries at least 48 h apart, and then shown as "check yourself, may still be live". We already return `null` for blocks (good). Treat other sources' 404s and errors the same way when ATS liveness lands (first report P0 #4).

### S10. Small signals on the job card (each a few hours)

- **Applied here before:** when a new job's company (normalized, S8) matches an application already on record, show "Rejected by Acme for Data Analyst on 2026-10-01, check whether they have a reapply wait" or "Application in progress at Acme". A loose match is fine because it only adds a note. Never a score change.
- **Posted in N cities:** group same-company, near-identical-text jobs into one card with "posted in 6 cities". Neutral wording, never "scam".
- **Find a referral:** two LinkedIn people-search links (`<Company> recruiter`, `<Company> <role keyword>`) on good matches, next to the outreach draft. Links only, never fetched.
- **Employment type from the posting text only** (permanent / contract / part-time / freelance, or unknown). Never guessed from the title. Flag it when it clashes with what the user said they want.

---

## 5. Outside search: worth taking

Short list. Most of `/apply` overlaps with the career-ops reports or with what Shortlisted already does.

- **Check our own PDFs the way an ATS reads them.** They pull the PDF's text layer (pypdf) and check that email, phone and links appear as **plain text** (not only as icons or hyperlinks), that there are no `(cid:…)` or `�` characters, and that the reading order matches the page. A unit test over `pdf.ts` output for each resume preset would catch layout regressions for free.
- **Echo traps** (`10-echo-traps.md`): flag 5+ word phrases and "posting voice" words copied from the ad into the letter. A cheap check after tailoring.
- **Cut by relevance, not by age.** When a resume overflows, score each line by relevance to the job, uniqueness, and whether the cover letter depends on it, then cut the lowest. Fits our tailoring curation step.
- **Follow-ups that only repeat what was sent:** drafts after 10 quiet days, at most two per application, using only claims from the submitted documents. Never sends.
- **Gaps across many jobs → a learning plan** (`/upskill`): combine the `skill_gaps` we already store per job into a "most-requested skills you lack" list. It also suggests nearby searches.
- **`/story` with name-free totals:** counts from the tracker with no company names, for a shareable result post. Same idea as the 2nd-pass "Hired wall".

---

## 6. Don't copy

- **Running community code.** Their site modules are TypeScript programs users copy in and are told to read first. Use declarative definitions (S1) that our own code interprets.
- **Rules that live only in prompts.** Almost every rule above is Markdown the AI is asked to follow, and the changelog is full of fixes for the AI not following it, which later moved into Python helpers (`scrape_state.py`, `rank_state.py`, `job_key.py`). Put the rules in TypeScript and tests from the start. Use the AI only for planning and judging.
- **Everything through one chat session.** Their state is a JSON file, and all work waits for the user to type `/scrape`. Our database and background runs are the better base.
- **The LaTeX toolchain and "exactly 2 pages".** PDFKit is faster and installs with the app. Take the checks, not the tools.

---

## 7. Where this fits in the merged roadmap (2nd-pass §4)

**Now (bug-level, small):**
1. S6 stop inventing `posted_at`, plus the age chip.
2. S9.1 scope LinkedIn's closed check to the top card and check the job ID after redirects.
3. S8 `normalizeCompany()` in the dedup key.
4. S10 applied-here-before note and referral links.

**Next (first slice of agentic search):**
1. S3 the plan's search part: function groups, per-language terms, occupation codes, results tracked per term.
2. S7 language gate and per-country work authorization, built with 2nd-pass A5/B7 as one eligibility module.
3. S4 rules in the agentic fetch step (source tag, title-match check, employer copy first, robots gate).
4. S5 source health in the Run Report.
5. The `JobSource` interface (S1 step 1), moving today's five sources behind it.

**Then:**
1. S2 public job banks, one country pack at a time, and occupation-code search.
2. S1 declarative source definitions and "Add a job site" with a live test before saving.
3. A shared catalog of source definitions.

---

## Appendix: reference files in ai-job-search

| Topic | File |
| :--- | :--- |
| Search run (steps, health check, cities, referral links) | `.claude/skills/job-scraper/SKILL.md` |
| Search terms (function groups, per language, plain vs `site:`) | `.claude/skills/job-scraper/search-queries.md` |
| Building search terms at setup | `.claude/commands/setup.md` §9 |
| Site module contract and generator | `.claude/commands/add-portal.md` |
| Fetch order, robots.txt, employer's own copy, listing pages | `.claude/skills/job-application-assistant/09-web-research.md` |
| Eligibility, permit timing, language gate, scoring weights | `.claude/skills/job-application-assistant/04-job-evaluation.md` |
| Ranking, deadline sweep, staleness, prior application, retries | `.claude/commands/rank.md`, `tools/rank_state.py` |
| Seen-before check, dedup key | `tools/scrape_state.py`, `tools/job_key.py` |
| Strict robots.txt check, browser-header retry | `tools/robots_check.py`, `tools/fetch_page.py` |
| Hidden-text / invisible-character guard | `tools/posting_guard.py` |
| Real failures behind the rules (ESCO #649, closed banner #280, posted date #390, retries #534) | `CHANGELOG.md` |
