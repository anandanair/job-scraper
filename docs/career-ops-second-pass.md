# career-ops, second pass: what the first report missed, and what to build first

> **Companion to** [career-ops-analysis.md](career-ops-analysis.md). Read that one for the full tour of career-ops v2.0.0. This one checks it, adds what it missed, and re-ranks the ideas around where Shortlisted is going: **every occupation, every country** and the **Profile → Plan → Search** (agentic search) direction.
> **Source:** `D:\dev\Fork\career-ops-main\career-ops-main` (v2.0.0, MIT code, CC BY 4.0 employer data). **Date:** 2026-12-21.

---

## 1. Bottom line

1. **The first report is accurate.** Every number and code claim I checked held up (section 2). Its P0 list (fact gate, prompt-injection guard, provenance, real ATS liveness) is still right.
2. **It missed the two biggest strategic levers, both on discovery:**
   - the **employer registry** (60,181 job boards, CC BY 4.0, so we can reuse it with credit), and
   - the **career-ops Map**, a free public index of job postings you can query with title, work type, country and date. Its interface is the exact shape our agentic search needs.
3. **Two parts of it pull against our scope.** It treats Singapore as "our roots" and puts tech ATSs first. The registry shows the opposite. The biggest boards are small-business ATSs (Paylocity, JOIN, Personio, JazzHR, Breezy, ApplicantPro), which carry nurses, retail, trades and office jobs. Build country packs and rank providers by how many boards they cover, not by tech fame.
4. **It missed a set of cheap, rule-based checks that work for any job:** years of experience the job asks for, closing dates, work-from-where eligibility, knock-out questions, and flagging scores as stale after a resume change. None of these need the AI, and most need no schema change.
5. **The product lesson behind 89.7k stars is trust plus proof, not features.** "What leaves your computer", "What it will not do", a real result story (740 evaluated → 1 offer) and a public wall of people it helped get hired. Also, career-ops says "apply better to fewer", and our daily streak rewards volume. That tension is worth settling (section 3E).

---

## 2. Check of the first report

### Confirmed on disk

| Claim | Checked |
| :--- | :--- |
| `verify-cv-facts.mjs` 6,280 lines, `posting-guard.mjs` 2,050, `scan.mjs` 7,469, `update-system.mjs` 8,437 | ✅ exact |
| 60,181 registry rows, 2,043 test files | ✅ exact |
| Our [job-manager.ts:108-110](../web/scripts/job-manager.ts#L108-L110) returns `true` for Greenhouse/Lever/Ashby without a request | ✅ still true |
| Our [remote-feeds.ts](../web/src/lib/scraper/remote-feeds.ts) still uses `normTitle.includes(tech)` (line 212), `desc.includes(q)` (line 219) and forces `"USD"` (line 253) | ✅ still true |
| [safe-fetch.ts](../web/src/lib/net/safe-fetch.ts) documents the DNS-rebinding gap | ✅ |
| No API-key redaction in `web/src/lib/llm/` | ✅ none found |
| [pdf.ts](../web/src/lib/pdf.ts) is Letter-only (`612×792`, `size: "LETTER"` for resume and cover letter) | ✅ |
| Grounding audit has exactly 3 codes (`unheld_target_title_claim`, `tenure_stack_fusion`, `missing_skill_leak`) | ✅ |

### Corrections to its framing

| First report says | Correction |
| :--- | :--- |
| "Singapore Market Intelligence… huge fit for Shortlisted's Singapore roots" (P2 #13) | Singapore is one user's case, not the product. Build a **country pack format** (pay period, tax/benefit terms, sponsor registers, public job banks, paper size). Singapore can be the first pack, but the format comes first. |
| New providers: "target Shortlisted's sweet spot first" (tech ATSs) | Rank by registry coverage. Top 10 by boards: Paylocity 8,617 · Greenhouse 6,880 · JOIN 6,223 · SmartRecruiters 5,187 · Personio 4,380 · Ashby 4,072 · Workday 3,543 · Workable 3,189 · JazzHR 3,105 · Teamtailor 2,891. Paylocity, JOIN, Personio, JazzHR, Breezy and ApplicantPro are small and mid-size employers across all industries. |
| Discovery = "add more providers" | Under the agentic search direction, discovery is **plan → query an index + known boards → judge each result**. The registry and the Map feed that loop directly. Providers still matter, but as the "read the posting" step, not as the search. |
| Registry "not auto-scanned… users pick companies manually" (listed as a career-ops weakness) | True for career-ops, but it's our opportunity: we can join the registry to the user's plan automatically (section 3A). |
| `SAFE_MAX_SCRAPE_PER_SOURCE = 30` is not discussed | That ceiling protects LinkedIn's guest endpoints. ATS JSON APIs are public and built to be read. Once we read registry boards, give ATS reads a separate limit (with per-host pacing from the first report's P1 #6). Otherwise 30/day caps the whole gain. |

---

## 3. What the first report missed

Each item: **what career-ops does → what we'd build → where.** Reference files are relative to the career-ops root.

### A. Discovery (feeds the agentic search)

**A1. Reuse the employer registry.** `employers/boards/<ats>/*.ndjson`, schema in `employers/schema.json`. Each row is a pointer only: `{ats, region, board, careers_url, name, website?}`. No postings, no personal data. 13.8 MB uncompressed. The data is CC BY 4.0 (`employers/README.md` → License), so we can ship or download it with credit.
- **Build:** a downloadable, compressed index (not bundled in the installer) behind `web/src/lib/registry/`. Uses: (1) autocomplete in Settings → Direct ATS companies ("Mercy Health" → their Paylocity board), (2) the agentic planner can pick boards by employer name or domain, (3) company intel gets a known careers URL.
- **Watch:** the `countries` field is in the schema but empty in all rows. Country has to come from the website TLD, the postings or company intel. Show the attribution line in Settings and the README.

**A2. The career-ops Map.** `providers/career-ops-index.mjs`. JSON-RPC `tools/call` → `search_postings` at `https://mcp.career-ops.org/mcp`. Only allowed arguments: `query, workplace, employment_type, candidate_country, first_seen_since, limit, cursor`. Their own client limits: 50 cards/page, 4 pages per search, 24 requests per scan, 1.1 s gap, 8 s timeout, and a random 0–10 min delay on scheduled runs so every install doesn't hit the server in the same minute.
- **Why it matters:** one free source covering tens of thousands of boards in every industry, searchable by country. That's the "search the open web" step of the agentic plan, without scraping search engines.
- **Before building anything:** ask the maintainers whether a third-party app may use it, and how. The server is theirs and limits requests per address. If yes, copy their privacy shape exactly: opt-in question on first use, send only search filters (never the resume), a "show what would be sent" debug view, and the same pacing. If no, the registry (A1) plus our own ATS readers still gets most of the value.

**A3. Suggest more titles, and retire dead ones.** `modes/titles.md`. It proposes adjacent titles from the CV ("the same job ships under many names") and also proposes *removing* titles, because a list that only grows keeps whatever it started with. Every change needs the user's yes.
- **Build:** we suggest 5 titles once, in setup. Add a periodic card: "People with your background also search for: …" plus "'X' found nothing useful in 30 days. Remove it?" Data comes from our own runs (results and scores per query).

**A4. Show what the filters threw away.** `filter-audit.mjs` (the title filter decides ~78% of everything scanned: 8,289 found → 6,499 dropped on title alone) and `discard-analytics.mjs`.
- **Build:** our funnel drops most candidates silently (hard filters, LLM title triage, quality floor). Add a "What we skipped and why" section to the Run Report, with counts per reason and a few example titles per reason. That's also how users spot a bad negative keyword. Pair it with the first report's filter-conflict check (P1 #6.5).

**A5. Work-from-where eligibility.** `docs/WORKPLACE_GEOGRAPHY.md`. Rules worth copying word for word: a bare "Remote" label is not evidence of your country; a timezone requirement is not a country; "UK only" or an excluded home country wins over "Worldwide"; "where we have a hiring presence" needs separate evidence. Europe ≠ EU ≠ EEA.
- **Build:** this is the general eligibility model the all-occupations memory asks for. A pure `web/src/lib/eligibility/geography.ts` returning `eligible | not_eligible | unclear` with the quoted evidence, used by triage and shown on the job card. Unclear never drops a job.

**A6. Turn companies seen in scans into tracked boards.** `discover-new-companies.mjs` + `discover-ats.mjs`: companies that keep appearing in results get proposed for direct board tracking, confirmed live (≥1 job) before adding.
- **Build:** "You've seen 4 good jobs from Acme. Track their job board directly?" Gets us off LinkedIn for companies the user likes.

**A7. Save any job from the browser.** The career-ops capture extension posts to `capture-server.mjs`, a 127.0.0.1-only receiver ("record without evaluating"). Most non-tech jobs live on sites we will never scrape (Indeed, hospital portals, government boards).
- **Build:** we already have a loopback server, a request guard and `/api/jobs/import`. A small "Save to Shortlisted" bookmarklet or extension that sends the URL plus the page's text is a short path. Watch the CSRF/origin rules in `request-guard.ts`: the capture route needs an explicit token, not a relaxed origin check.

**A8. Promote LinkedIn alert-email paste** (first report P3 #18) to "Next". We just spent a PR on LinkedIn throttling. Pasting the alert email skips LinkedIn's rate limits entirely.

### B. Judging: cheap, rule-based, safe when unsure

**B1. Years of experience the job asks for.** `jd-years.mjs` (970 lines, no AI). It finds "N years" mentions and keeps only the ones about the candidate's experience (not company age, contract length or "4-year degree"). It tags each one required or preferred, and overall, per-skill or degree-substitute ("7 with a BS or 5 with an MS"). Then it gates on the *lowest* required overall floor. Default: label "above your range", never drop.
- **Why for us:** it works for every occupation, unlike our tech-stack fields. Titles mislead ("Lead" asks for 4 years, "Analyst" for 10). **Build** `web/src/lib/jd/years.ts`. Feed it to triage as a fact and show it as a chip.

**B2. The safe pre-filter rules.** `prescore.mjs`, header comment. These four rules should govern every one of our deterministic filters and the LLM-triage fallback:
1. A signal with no evidence scores 4/5, not a neutral 3.
2. A skip needs evidence: if every signal is unknown, keep the job.
3. Pay alone can't veto (posted pay is the least reliable field).
4. An error inside a check leaves that check "unknown". It never drops the job.

**B3. Don't invent a fit for a job outside the user's field.** `modes/_shared.md` → Archetype Detection. If the job matches none of the user's targets, say so and score that part at the bottom. Don't force it into the nearest label: "a confident fit narrative for a job the user is not applying for is worse than a low score". Add this rule to `evaluateJobFit` for both search modes.

**B4. One score-to-action table.** `lib/score-action.mjs` is the only place score bands live, and every gate reads it. Ours are scattered: literal `dream_score >= 60` four times in [queries.ts](../web/src/lib/supabase/queries.ts) (lines 97, 188, 497, 1251), `MIN_SCORE_THRESHOLD`/`MIN_DREAM_THRESHOLD = 60` in [customize-resumes.ts:30-31](../web/scripts/customize-resumes.ts#L30-L31), more in `lib/setup/firstRun.ts`, plus the triage floors 68/52/35. **Build** `web/src/lib/score-bands.ts` and a test that fails on a bare threshold literal in those files. A small refactor that prevents a whole class of drift.

**B5. Flag scores as stale after the resume changes.** `reeval-candidates.mjs`: a score is fixed when computed, but the resume keeps changing. **Build:** store a resume fingerprint (hash of `formatResumeToText`) in `score_breakdown`. When it differs from the current one, show "Scored before your last resume update · Score again" on Best matches, with a batch option. No migration (JSONB).

**B6. Closing dates.** `closing-soon.mjs`. Government, healthcare, education and graduate jobs have deadlines. **Build:** extract "apply by / closes / deadline" from the description. Show a "Closes in 3 days" chip, sort the Apply Sprint by it, and expire the job after the date (a stronger signal than the 30-day rule).

**B7. Visa-sponsor registers.** `sponsor-check.mjs` checks employers against the UK's public register of licensed sponsors, without the AI. Most postings say nothing about sponsorship, so the register is the only evidence. **Build:** part of the country pack. Some governments publish sponsor lists as files (the UK register; the Netherlands IND recognised-sponsor list). Show "Licensed sponsor" only for users who say they need sponsorship.

**B8. One skills dictionary.** `skill-extract.mjs` exists because three copies of the synonym list drifted ("k8s" not matching "Kubernetes"). We have synonyms in `screening/match.ts`, `title-relevance.ts` and the RemoteOK concepts. Merge them into one dictionary that also covers non-tech terms (RN ↔ Registered Nurse, CPA, HGV/CDL, forklift licence).

**B9. Role clarity.** `role-clarity.mjs`: six facts a candidate needs before spending an interview (supervisor, scope, deliverables, …). A vague-posting chip ("Doesn't say who you'd report to or what you'd deliver") gives users a fair reason to pass.

**B10. A short candidate brief for cheap passes.** `modes/triage.md` reads only a compact `_brief.md`, not the full CV. Our title triage is already cheap. For the agentic loop, which will judge many more pages, keep a cached ~1 KB brief (target roles, level, hard rules, top skills) instead of the full resume text that `evaluateJobFit` sends today ([llm.ts:323](../web/src/lib/llm.ts#L323)).

### C. Applying

**C1. Knock-out question check.** `docs/APPLY_AUTOFILL.md` §2. Before drafting answers, check the form's questions against the profile: years, degree, work authorization, sponsorship, pay floor. Stop with a warning when an honest answer will likely auto-reject. **Build:** in Apply Kit → Questions, compare each pasted question with the six saved facts in `screening_vault`. Rules only.

**C2. Recruiter-side checks in the writing prompts.** `modes/heuristics/recruiter-side.md`. A private "risk map" (can they do it / senior enough / domain / logistics / generic?) shapes the document without being printed. A "six-second test": the top third of the resume must show the target role, the strongest match and one outcome. These are short additions to `curateResumeStrategy` and the cover-letter prompt.

**C3. Reuse a tailored resume for a near-identical job.** `jd-similarity.mjs`. Same company re-posts or the same role in two cities shouldn't cost another ~3.3 AI calls. Offer "Use your resume for the Boston posting (97% the same job)".

**C4. Already done here:** keyword coverage is diagnostic only in career-ops (`keyword-match.mjs`: "never injects keywords"). Our Job fit panel already shows missing/included keywords the same way. Keep it that way.

### D. Learning from the user

**D1. Turn corrections into proposed rules.** `modes/retro.md` + `learn.mjs`. At most five proposed rules per session, each with the user's own words quoted as evidence. Only accepted ones are saved. Facts about the candidate are never saved as rules.
- **Build:** our users correct us constantly: "Not for me", quick-edit chips (Shorter / More casual), "Change it like this" text, edits in the tailored studio. Every so often show: "You've asked for shorter letters 6 times. Make 'keep letters under 200 words' a standing rule?" Accepted rules go to `tailoring_preferences.custom_guidance` or `dream_job_profile` dealbreakers.

**D2. Reasons on "Not for me".** `templates/discard-reasons.yml`: a fixed list of reasons (pay too low, on-site required, seniority, location, …), free text when none fits, and new reasons added when "other" keeps growing around one idea. **Build:** optional one-tap reason chips on Pass / Not for me. Feeds D1, A4 and analytics ("you passed on 14 on-site jobs this month: turn on Remote only?"). Store it in `status_history` or a small JSONB, no new table.

**D3. Annotate, never hide.** `rank-pipeline.mjs`: "a relevance pass that removes rows hides roles from you; one that writes a score and a reason next to each row doesn't". Our quality floor has to drop jobs before fetching details (quota). That's fine, but everything that *was* fetched should stay visible with its reason. Combine with A4.

**D4. Analytics that wait for enough data.** `modes/patterns.md` refuses to run below 5 sent applications. `rejection-latency.mjs` flags employers that go quiet after interviews. `process-quality.mjs` tracks hiring-process friction per company, separate from fit. Add these minimum counts to the first report's calibration cards (P1 #9.5).

### E. Product and growth: why it has 89.7k stars

- **Proof first.** The README opens with one person's numbers: 740 evaluated → 68 applied → 12 interviews → 1 offer. Then it shows a **Hired wall**: public GitHub issues from people who got hired, drafted by `hired-share.mjs`, which shows the exact text and opens a prefilled issue that the user submits. **For us:** when an application moves to Accepted, offer "Share your story" (prefilled GitHub issue, nothing sent automatically) and a wall in the README.
- **"What leaves your computer"** (README section). Every outbound destination, listed in plain words. **For us:** a list we owe users anyway. AI provider; LinkedIn / CareersFuture / RemoteOK / ATS boards; company intel (Wikidata, Brave/DuckDuckGo/Startpage, Glassdoor via search, Hacker News, Reddit, GitHub); GitHub for updates; Supabase only in sync mode. Put it in the README and in Settings → Data.
- **"What it will not do".** Never submits, never sends email, won't push you to apply below the threshold. We hold the same lines and should say so.
- **First value in one step.** career-ops starts with "Paste one job you were about to apply to tonight". Our first value comes after database + AI key + resume + preferences + a scrape. **For us:** after the AI key and resume steps, offer "Try it on one job now" (paste a URL → score + tailored resume) next to "Set up my daily search". The importer and scoring already exist.
- **Volume vs. quality.** Their values line is "Apply better to fewer". Our streak counts applications per day, so it can reward applying to weak fits. **Proposal:** a day counts toward the streak if you apply to a job above the apply band, *or* you finish a triage session. Then the habit loop rewards good decisions, not spray.
- Smaller: 20 README translations, a sponsor policy saying money never changes rankings, and a short manifesto with public signatures. Nice to have, not now.

---

## 4. Re-ranked roadmap (both reports merged)

**Now: small, rule-based, mostly no schema change**
1. First report's weekend wins 1–3: key redaction + request-guard hardening, the `remote-feeds.ts` word-boundary/currency fixes, real Greenhouse/Lever/Ashby/RemoteOK liveness.
2. B4 one score-bands module (refactor + guard test).
3. B2 safe pre-filter rules applied to existing hard filters and the triage fallback.
4. D2 "Not for me" reasons + A4 "What we skipped" in Run Reports.
5. B1 years-required + B6 closing dates (pure parsers + chips).
6. C1 knock-out check in Apply Kit, B5 stale-score flag.
7. E "What leaves your computer" + "What it will not do" in the README and Settings.

**Next: discovery, built as the first slice of agentic search**
1. Ask the career-ops maintainers about Map use (A2). Decide based on the answer.
2. Shared `scraperFetch()` with per-host pacing (first report P1 #6.1) + a separate ATS read limit (section 2).
3. Registry index (A1) + readers for the top small-business ATSs by board count (Paylocity, JOIN, Personio, SmartRecruiters, Workable, JazzHR, Teamtailor, Recruitee, Breezy).
4. A5 work-from-where eligibility, B7 sponsor registers, packaged as the first country pack.
5. A7 browser capture, A8 LinkedIn alert paste, A6 "track this company's board".
6. First report P1 #5 listing key + repost detection (needed once results come from several sources).

**Then: trust in what we write** (first report P0 #1–#3, still valid)
Fact gate v2 (start with bullet drift + number checks), prompt-injection guard + untrusted wrapper with a coverage test, 4-state provenance for saved answers. Add C2 recruiter-side prompt checks and C3 resume reuse here.

**Later:** D1 learned rules, the reply/invite classifier, follow-up cadence, calibration/velocity analytics with D4 minimums, contacts + Connections.csv, the interview suite, comp observations, E Hired wall and first-value path.

---

## 5. Don't copy (additions to the first report's list)

- **Prompt-only legal tables.** Several `templates/*.yml` files say "no script reads this file at runtime". The model judges them. If we add legal context, keep it as dated data with sources, shown to the user, and never let it change a score silently.
- **A separate extension codebase before the capture route is solid.** A bookmarklet first. An extension only if users ask.
- **Agent-CLI token economics.** Their full evaluation reads tens of thousands of tokens of context per job. Our structured-call design is the right one. Borrow their rules, not their prompts.
