# Deep-Dive Analysis: `career-ops` (v2.0.0) & What Shortlisted Should Learn From It

> **Source analyzed (read-only):** `D:\dev\Fork\career-ops-main\career-ops-main` (`career-ops-hq/career-ops`, v2.0.0)  
> **Target application:** Shortlisted (`d:\dev\JOBS\job-scraper`, v3.4.0+)  
> **Analysis date:** December 2026  
> **Method:** Five parallel read-only subsystem audits covering every major directory and core script of `career-ops`, cross-checked directly against Shortlisted's current TypeScript codebase (`scoring.ts`, `resume-tailor-guardrails.ts`, `ats-boards.ts`, `remote-feeds.ts`, `job-manager.ts`, `safe-fetch.ts`, `request-guard.ts`, `proxy.ts`, `llm.ts`, `llm/gateway.ts`, `pdf.ts`, and `memory/context.md`).

---

## Executive Summary

`career-ops` is one of the most thoroughly engineered open-source job-search tools ever built. Beneath its viral AI-CLI positioning lies a remarkably mature set of **deterministic domain engines, anti-hallucination verification gates, epistemic honesty contracts, security defenses, and full-lifecycle job-search workflows** shaped by 900+ contributors and real-world job-search failure modes.

Scale snapshot verified directly on disk:

| Metric | `career-ops` v2.0.0 |
| :--- | :--- |
| Provider modules (`providers/`) | **207** modules (**203 active** + 4 retired tombstones) + **30** shared helpers (`_*.mjs`, `_types.js`) |
| Shipped employer registry (`employers/boards/`) | **60,181** company boards across **29 ATS directories** (13.83 MB NDJSON, CC-BY-4.0) |
| Root automation & verification scripts | **200+** standalone `.mjs` scripts (single responsibility, zero framework overhead) |
| Agent prompt modes (`modes/`) | **257** Markdown files across **23 market/language sets** (including `modes/sg/` for Singapore) |
| Jurisdiction compliance tables (`templates/*.yml`) | **14** structured YAML datasets (benchmarks, discard reasons, states, covenants, immigration, AI disclosure, agency licensing, protected grounds, etc.) |
| Automated test suites (`tests/`) | **2,043** auto-discovered `*.test.mjs` files (294 under `tests/providers/`) |
| Pipeline health checks (`verify-pipeline.mjs`) | **19** distinct structural and integrity checks |
| Companion UIs | Go Bubble Tea TUI (`dashboard/`) + experimental alpha Next.js UI (`web/`, 19 pages, 72 API routes) + plugin system (17 registry entries) |

**The headline lesson for Shortlisted is clear:**

> **Do not copy `career-ops`'s architecture. Copy its domain engines, deterministic guardrails, epistemic honesty contracts, and workflow depth.**

Shortlisted is **already ahead** of `career-ops` in database ergonomics (local PGlite + Supabase sync), multi-provider LLM execution (direct official SDK gateway vs. shelling out to coding CLIs), interactive Web UI polish, Daily Apply Sprint habit mechanics, in-memory PDFKit typesetting (~25 ms vs. Chromium), packaged desktop/portable distribution, live run observability, and Rust TLS/JA4 impersonation (`impit`).

Where `career-ops` leaps ahead—and where Shortlisted has the highest ROI opportunities—is in:
1. **Deterministic verification** (a 6,280-line CV fact gate catching metric drift, authorship conflation, verb inflation, and client-as-employer swaps; plus 4-state story provenance that never lets unverified numbers decay into "facts").
2. **Untrusted-content & privacy security** (a full HTML/CSS/invisible-char/9-language prompt-injection guard, `U+200B` envelope delimiter neutralization, `pinnedLookup()` DNS-rebinding closure, `redactKey()`, and opt-in outbound PII guard).
3. **Discovery & posting integrity** (two-rung liveness across 20+ ATSs with asymmetric error semantics, authoritative `listing_key` + 64-bit SimHash cross-listing detection, 3-constraint repost/ghost-job detection, confirm-at-employer cascade, and hardened HTTP/pacing/caching).
4. **Post-apply intelligence & lifecycle depth** (zero-LLM reply/invite classification, smart follow-up cadence, score calibration against real outcomes, funnel velocity with right-censoring, bonus-stripping all-in comp comparator, `stated` salary tracking, contacts + LinkedIn `Connections.csv` warm-intro join, stateful multi-round interview prep, and Singapore MOM/CPF/FCF intelligence).

---

## 1. How `career-ops` Works From the Ground Up

### 1.1 Architecture Map

```mermaid
flowchart TD
    subgraph UserLayer ["User Layer (never overwritten on update)"]
        CV["cv.md + article-digest.md + writing-samples/"]
        PROF["config/profile.yml + privacy.yml + cv-facts.json"]
        RULES["modes/_profile.md + _custom.md + voice-dna.md"]
        PORT["portals.yml + data/blacklist.md"]
        DATA["data/ (applications.md, pipeline.md, scan-history.tsv, status-log.tsv, contacts.tsv, salary-observations.tsv)"]
        OUT["reports/NNN-*.md + jds/ + output/ + interview-prep/"]
    end

    subgraph SystemLayer ["System Layer (auto-updated via update-system.mjs)"]
        AGENTS["AGENTS.md + thin CLI wrappers (Claude, Codex, OpenCode, AGY, ...)"]
        MODES["modes/*.md (A-H rubric, 23 market sets incl. modes/sg/)"]
        PROV["providers/ (203 active modules + _http/_tls/_ip-guard/_http-cache)"]
        EMP["employers/boards/ (60,181 ATS boards, NDJSON)"]
        TMPL["templates/*.yml (14 compliance/state/benchmark tables)"]
        GUARDS["Deterministic Gates (posting-guard, verify-cv-facts, verify-ats, cv-voice, story-provenance-check)"]
    end

    subgraph DerivedAndUI ["Derived Layer & Companion UIs"]
        SQL["data/applications.db (node:sqlite rebuildable index)"]
        TUI["dashboard/ (Go Bubble Tea TUI)"]
        WEB["web/ (alpha Next.js UI shelling out to CLI scripts)"]
        PLUG["plugins/ + plugins-registry/ (17 entries, 5 closed hooks)"]
    end

    EMP -->|"employers-pick.mjs (offline)"| PORT
    PROV -->|"scan.mjs (zero-token)"| DATA
    DATA -->|"liveness + confirm-at-employer + posting-guard"| GUARDS
    GUARDS -->|"clean JD + untrusted envelope"| MODES
    AGENTS --> MODES
    PROF --> MODES
    CV --> MODES
    RULES --> MODES
    TMPL --> MODES
    MODES -->|"draft report + CV + cover + answers"| GUARDS
    GUARDS -->|"pass/warn/block"| OUT
    DATA -->|"rebuildable sync"| SQL
    DATA --> TUI
    DATA --> WEB
    PLUG -->|"admission gate + sanitized return"| DATA
```

### 1.2 The Five Core Pillars

#### Pillar A: Data Contract & Multi-CLI Design (`ARCHITECTURE.md`, `DATA_CONTRACT.md`)
- **Three non-negotiable commitments:** Local-first (no account/server required for core), AI-agnostic (prompt brain in `modes/*.md` executed by any agent-skill-standard CLI), and strict human-in-the-loop (never auto-submits; no mail transport exists anywhere in the repo).
- **Files are canonical; databases are derived:** `data/applications.md`, `reports/`, and `data/pipeline.md` are the permanent git-diffable source of truth; `data/applications.db` (`node:sqlite`, schema v5) is strictly a rebuildable query index.
- **Strict 3-way path ownership:** `USER_PATHS` (never touched by updates), `SYSTEM_PATHS` (manifest-driven in `lib/update-manifest.mjs`), and repo-only files (`employers/inbox/`, `web/`, `SIGNATURES.md`). Enforced in CI by `validate-system-paths-coverage.mjs` (fail-closed: empty `git ls-files` fails).
- **Single cross-process locking primitive:** `lib/dir-lock.mjs` (atomic `mkdir`, PID-liveness-first staleness check, secondary `.recover` guard against reclaim races, Windows sharing-violation retries, progress-extended bounded waits).

#### Pillar B: Discovery, Registry, Shared Map & Liveness (`providers/`, `employers/`, `scan.mjs`)
- **203 active zero-token provider modules** dynamically loaded alphabetically by `providers/_registry.mjs`:
  - **Core ATS JSON/embed APIs (~90+):** Greenhouse, Ashby (64 MB cap + `?embed=js` fallback), Lever (US/EU), Workable, SmartRecruiters, Rippling, Join, Recruitee, Breezy, BambooHR, Pinpoint, Dover, Gem, Comeet, Personio, Teamtailor, JazzHR, Keka, Kula, Manatal, HiBob, Deel, Zoho Recruit, and more.
  - **Enterprise portals (~25+):** Workday (CXS API + facet splitting), SuccessFactors (modern & classic), Oracle Cloud, CSOD, ADP MyJobs/WorkforceNow, iCIMS, Taleo, PeopleSoft, Phenom, Eightfold, Avature, Radancy, plus single-company adapters (Amazon, Apple, Atlassian, Google, Goldman, IBM, Notion, TikTok, Alibaba, Tencent, Meituan, Garena, etc.).
  - **SEA / APAC / regional boards:** `mycareersfuture.mjs`, `jobstreet.mjs`, `glints.mjs` (GraphQL), `kalibrr.mjs`, `garena.mjs`, `techinasia.mjs` (Algolia), `itviec.mjs`, `careerviet.mjs`, `darwinbox.mjs`, `instahyre.mjs`, `yourator.mjs`, plus EU/LatAm public job banks.
  - **Remote / VC / non-ATS:** Himalayas, RemoteOK, Remotive, WeWorkRemotely, Jobicy, Wellfound, WTTJ, a16z/Consider/Getro VC boards, HN Who's Hiring, Telegram channels, sitemaps, `wp-job-manager`, and `local-parser`.
- **Hardened shared HTTP layer (`providers/_*.mjs`):**
  - `_http.mjs`: pins `accept-encoding: gzip, deflate, br` (avoiding a Node `zstd` truncation bug on `amazon.jobs` returning 1,024 bytes with HTTP 200), separate body caps (`10 MB` success / `256 KB` error), `redirect: 'error'` default, `Retry-After` numeric parsing before `Date.parse`, non-retryable list (`cf-mitigated: challenge`, refused redirect, `response_too_large`, blocked IP, timeout).
  - `_tls-connect.mjs`: custom `node:tls` ClientHello cipher order / ALPN tuning specifically for Workday (`83/90` boards returned Cloudflare 429 on Node defaults; other hosts use `http/1.1` ALPN to avoid resets).
  - `_connection-scope.mjs`: `AsyncLocalStorage` per-board private `undici.Agent` destroyed in `finally` (fixed **1,927 leaked ESTABLISHED sockets** across 2,000 BambooHR boards).
  - `_host-pacing.mjs`: host-**family** AIMD token bucket (e.g. `greenhouse` default 360 req/min / 6 req/s, treating 403 as rate limit; 30 s cooldown scaling 8x up to 5 min; 20 clean hits halves interval).
  - `_dns-cache.mjs`: lookup coalescing (turned 29 parallel lookups into 1 to stop tripping Pi-hole's 1,000/min limit), 5-min TTL, negative caching only for resolver failures (never `ENOTFOUND`).
  - `_ip-guard.mjs`: lookup-time SSRF guard blocking 11 IPv4 CIDRs, IPv6 transition prefixes (IPv4-mapped, NAT64, 6to4, ISATAP, Teredo), non-canonical/octal quads, plus DNS sinkhole detection (`0.0.0.0`, `192.0.0.88`).
  - `_http-cache.mjs`: `ETag`/`If-None-Match` + `304` revalidation cached under SHA-256 of `method + url + ALL sorted headers` (since tenants like `adp-myjobs` route via `orgoid` header), stripping cookies/auth headers before persisting.
- **60,181-row open employer registry (`employers/`) + opt-in Map (`lib/career-ops-index.mjs`):**
  - Pointer-only NDJSON (zero job postings stored), Draft 2020-12 schema with per-ATS board regexes, immutable `retired: true` tombstones (so dead boards aren't re-added by future PRs), and CC-BY-4.0 contribution manifests (398 files, heavily seeded via Wayback/CommonCrawl/VC portfolios).
  - Contributors drop files in `employers/inbox/`; CI runs the **base branch's** validator so PRs cannot weaken checks.
  - The separate hosted **career-ops Map** (`https://mcp.career-ops.org/mcp`) searches postings across the index with explicit opt-in consent (`index: ask|on|off`), strict outbound parameter allowlist (never sends CV or profile), daily rotating rate-limit keys, resumable cursors, and a random 10-minute startup spread on scheduled runs.
- **Two-rung liveness, confirm-at-employer, fingerprinting & repost detection:**
  - `liveness-api.mjs` (21 zero-token entries) explicitly marks `api404Authoritative: false` for Lever, Ashby, SmartRecruiters, and Arbeitsagentur; inspects Workday `403` JSON bodies for withdrawn text; checks Atlassian's list page because closed detail pages stay HTTP 200.
  - `liveness-core.mjs` classifies rendered pages with asymmetric caution (401/403/429/5xx, bot walls, and pages <300 chars return `uncertain`, never `expired`) and guards expiry phrases against live prose (*"until the position has been filled"*).
  - `confirm-at-employer.mjs` resolves aggregator links (LinkedIn, Indeed, Wellfound, etc.) back to the canonical employer ATS posting (never trusting an aggregator page alone).
  - `listing-fingerprint.mjs` creates authoritative `listing_v1_` SHA-256 keys from `[provider, board_slug, posting_id]`; `fingerprint-core.mjs` computes 64-bit 3-shingle SimHash (threshold `0.92`, 90-day window) to spot cross-listed agency reposts.
  - `detect-reposts.mjs` eliminates sibling-role and cross-board false positives with 3 hard constraints: `minSpan >= 1 day`, exact word-set `titleIdentityKey`, and same `sourceHost` (plus `aggregator: true` opt-out).

#### Pillar C: Evaluation, A–H Rubric, Market Sets & Security (`modes/oferta.md`, `posting-guard.mjs`, `templates/*.yml`)
- **Pre-evaluation gates run before spending tokens on A–H:** liveness → confirm-at-employer → `posting-guard.mjs` → public-fact cache → blacklist → explicit dealbreaker → agency confirmation (stops on `"our client"` / undisclosed employer) → bounded 5-query WebSearch budget.
- **A–H Report:**
  - **A (Role Summary):** archetype, geo-mismatch (ATS field vs. JD body), 4-tier work-auth check (`Sponsors` / `Not needed` / `Unstated` [neutral] / `No sponsorship` [only hard stop, verbatim quote required]).
  - **B (Two-Pass Match with CV):** Pass 1 assigns requirement `Importance` (`critical|high|meaningful|preferred|low_signal`) and `JD signal` (`stated|structural|inferred`) **before reading `cv.md`**; Pass 2 fills match/gaps without revising importance. **`inferred` rows can never be `critical` or `high` or trigger hard stops.**
  - **C (Level & Strategy):** "sell senior without lying" + downlevel defense plan.
  - **D (Comp & Demand):** 10-type company taxonomy, reliability tiers (`High/Medium/Low/Unknown`), never defaults unknown pay to `3/5` and never fabricates pay from training memory.
  - **E (Customization Plan)**, **F (Interview Plan — STAR+R stories)**.
  - **G (Posting Legitimacy):** orthogonal to fit score (`High Confidence` / `Proceed with Caution` / `Suspicious`), 7 core signals + 15 conditional compliance/scam signals (`modes/oferta-signals/*.md`), including Signal 18 recruiter-identity scam verification.
  - **H (Draft Application Answers)** — only generated at score `>= 4.5`.
- **Evidence confidence** (`High/Medium/Low`) is tracked separately from both the 1–5 fit score and Block G legitimacy, naming up to 3 concrete `confidence_gaps`.
- **Singapore market pack (`modes/sg/`):** monthly SGD base annualization (`monthly × 12 + AWS + variable`), CPF citizen/PR-only awareness (never assume CPF for pass holders), EP age-scaled fixed-floor check (explicitly never hardcoding MOM thresholds), MyCareersFuture 14-day FCF cross-check and salary-range consistency.
- **14 Compliance/Reference YAML Knowledge Bases (`templates/*.yml`):** strictly data-not-instructions, carrying `effective`, `as_of`, official regulator URLs, lawful-screening contrasts, and checked for staleness by `check-table-freshness.mjs`.
- **Deterministic Prompt-Injection & Privacy Guards:**
  - `posting-guard.mjs` (2,050 lines): parses HTML/CSS (`var()` graph resolution, hidden attrs, tiny font, opacity/scale 0, off-canvas), strips invisible/bidi/tag chars (`U+E0000–E007F`) with Arabic/Indic/flag-emoji false-positive guards, flags mixed-script homoglyphs, detects ~25 instruction-shaped patterns across **9 languages** (EN, DE, ES, FR, IT, PT, RU, ZH, JA), still scans tiny-font text for injection, and emits `**Integrity:** clean|flagged` via `--verdict` so hidden payloads don't enter model context.
  - `lib/untrusted-input.mjs`: wraps untrusted text and breaks forged closing markers by inserting `U+200B`.
  - `lib/privacy-guard.mjs` + `lib/llm-outbound.mjs` + `lib/pii-interceptor.mjs`: fail-closed outbound LLM boundary blocking configured exact values (5-char floor) and opt-in auto-detect patterns, never leaking values in errors (only YAML key path + hit count), requiring two-factor bypass (`PRIVACY_GUARD=off` + `PRIVACY_BYPASS_TOKEN`).
  - `lib/egress-proxy.mjs` + `lib/hardened-chromium.mjs`: local `127.0.0.1:0` proxy with `pinnedLookup()` closing redirect/DNS-rebinding TOCTOU in Playwright and curl.
- **Golden Eval Harness (`eval-golden.mjs`):** 15 synthetic JDs (hybrids, prompt injection, ghost/evergreen, under-level, Spanish onsite) with offline replay, archetype hard-gate (`>= 0.8`), tolerance-banded score check (`±0.5`), and independent v2 `expect` gates (e.g. injection must be flagged).

#### Pillar D: Anti-Hallucination, Story Provenance, Voice DNA & ATS/PDF Pipeline
- **`verify-cv-facts.mjs` (6,280 lines / 347 KB)** — deterministic hard gate across HTML, Markdown, LaTeX, cover letters, and PDF renders catching **8 distinct fabrication/drift classes**:
  1. **Metric & number drift** (Unicode digit folding, spelled-out numbers, currency/ISO normalization, `k/m/b/lakh/crore`, performance units, lazy modifier window `MODIFIER_WINDOW = 4`, range endpoint borrowing `"30 to 60%"`, clause-scoped plan-horizon & JD-requirement carve-outs).
  2. **Named entities, employers, titles, tools, awards** (structured fields + dotted tool names like `Node.js`/`.NET` + Markdown link URL-target stripping so URL slugs can't vouch for claims).
  3. **Structured record associations** (customer-as-employer conflation, employment date contradictions, title-to-employer/date swap, degree-school swap, graduation year drift, metric-context borrowing across roles).
  4. **Delegated / team authorship conflation** (`"oversaw vendor that built X"` / `"teammate built X"` / `"co-authored X"` → claiming direct sole execution `"Built X"`).
  5. **Scope-verb inflation** (3-tier hierarchy: participation → execution → ownership, clause-scoped on both sides).
  6. **Source-anchored bullet drift (inverted default!)** — anchors each tailored bullet to its closest source bullet (excluding the bullet's own verb from anchor scoring) and flags **any** clause-opening predicate word absent from the anchor unless in `allow_swaps`. Solves the open-ended synonym-table failure (`"Used Kafka"` → `"Spearheaded Kafka"`).
  7. **Adoption / reach inflation** (`used daily`, `org-wide`, `company-wide`, `adopted by`, `standard across`).
  8. **Visibility redaction** (`<!-- visibility: hidden|ask -->` masked out of source text so withheld items can't even vouch for claims).
- **4-State Story Provenance (`story-provenance-check.mjs`):**
  - `user-cannot-confirm` (HARD override checked FIRST, even if the number appears in `cv.md` — never decays back!)
  - `existing` (`source: cv.md` or `user-stated YYYY-MM-DD`)
  - `supportedByResume` (context words present, number unverified in scope)
  - `derivedUnverified` (safe default when unmarked)
  - **4-Outcome Confirmation UX Invariant:** never lead with an unverified number as confirm/deny (invites guessing). Offer: (a) confirm as stated, (b) provide correct figure, (c) mark narrative-only, (d) "I don't know" → permanent `user-cannot-confirm`.
- **Voice DNA & Anti-AI Writing (`voice-dna.template.md`, `cv-voice.mjs`, `writing-profile.mjs`):**
  - 2-tier split: Tier 1 anti-AI-slop rules everywhere (incl. CVs: dead vocab, negative parallelisms, puffery, metronome rhythm); Tier 2 conversational prose (contractions, And/But/So openers, hedging) **only** in cover letters/outreach, never CVs.
  - `cv-voice.mjs` allowlists banned words already present in `cv.md` (and `voice-dna.md` outside `Banned` headings!).
  - `writing-profile.mjs` computes zero-LLM stylometry bounds (sentence mean/max, contraction rate, first-person rate) from user writing samples to emit non-blocking drift warnings.
- **ATS & PDF Discipline (`ats-payload.mjs`, `verify-ats.mjs`, `templates/ats-rules.yml`, `generate-pdf.mjs`):**
  - `ats-payload.mjs` folds CSS-gap `competencies[]` into comma-separated `skills[]` and reports 3 human-only lints (`employer-in-role`, `parenthetical-in-company`, `multiple-date-ranges`).
  - `verify-ats.mjs` scores 8 structural checks (100 pts) with CJK char weighting and `<header>`/`<footer>` contact-reachability penalties; `cv-template.ats.html` explicitly disables ligatures (`font-variant-ligatures: none`).
  - `templates/ats-rules.yml` documents `cannot_catch` blind spots (`::before` + `position: absolute` = 0 extracted glyphs; `small-caps` / `letter-spacing` glyph-run fragmentation).
  - `generate-pdf.mjs` wraps hyphenated words in `white-space:nowrap`, warns below **`MIN_PAGE_FILL = 0.9`** on 1-page CVs, and **never overwrites a valid PDF on overflow** (writes sibling `.overflow.pdf`).
  - External proof (`github-evidence.mjs`, `skill-proof-core.mjs`): strict 4-tier epistemics (`STRONG` / `PARTIAL` / `NO EVIDENCE` [complete coverage only!] / `UNABLE TO VERIFY`), never sums PRs + commits, excludes forks.

#### Pillar E: Post-Apply Lifecycle, Analytics, Comp & Networking
- **Interview Suite:** 4 audiences (`recruiter-screen`, `hiring-manager`, `peer-tech`, `panel-mixed`), `panelist-roles.mjs` (.ics/text classifier), `stated_priorities` continuity across rounds, strict `real` vs `practice` session boundary, post-interview debrief syncing dealbreakers/contacts/corrected facts (`~~old~~ **new**`), `interview-redflag.md` (interviewer turns only + `protected-grounds.yml`), `ics-interview.mjs` (full RFC 5545 + Outlook `VTIMEZONE`), `plan-ics.mjs` prep calendar export, and `assessment-log.mjs` take-home deadline tracker with `[constraint:no-ai]` hard stop.
- **Follow-ups & Reply Watch:** role-stage cadence (`Applied`: 7d/7d max 2 → cold; `Responded`/`Assessment`/`Interview`: 1d/3d), repliable-contact escalation (`urgent` vs `overdue`), paste-email/invite classifier (**Reject checked before Offer** so *"unable to offer"* never misclassifies), `invite-evidence.mjs` weighted scoring (`>=4` + strong/direct), AI-interviewer detection (`Alex`/`Apriora` vs `HireVue`), 3-question clarification draft, human-approved state proposals with optimistic row/hash checks.
- **Analytics & Calibration:** `calibrate.mjs` score-band outcome verification (`separating` / `flat` / `inverted` / `insufficient`, `min-band-n = 5`), `funnel-velocity.mjs` (median + p75 hop times excluding backfill/manual transitions + right-censored still-waiting), `analyze-patterns.mjs` (ATS vendor monoculture leave-one-out dead-channel detector, Wilson 95% CI role-family lift, recorded vs forecasted discard reasons), `company-history.mjs` (2-axis responsiveness + repost churn), `interview-jd-terms.mjs` (Laplace-smoothed `log2` term lift on Interview vs Applied JDs), `upskill.mjs` (weighted `(5 - score)` skill-gap rollup).
- **Comp & Offer Prep:** `salary-gap.mjs` (multi-source observations: `desired`, `advertised`, `actual`, **`stated`** — trust-tiered, strict currency match, never compares `UNKNOWN === UNKNOWN`), `_salary-text.mjs` (Indian lakhs, Swiss apostrophes, `N薪`, `$90,000 - 120k` unit inheritance, `"annual review"` guard), `comp-fields.mjs` (`withoutBonusFigures`), `all-in-comp.mjs` (`notGiven` instead of imputing), `negotiation-roi.mjs` (same-sentence CV match required), `offer-prep.md` (describe-never-judge clause walk, Case A/B posting-vs-contract deltas, statutory covenant notes).
- **Networking & Apply Kit:** `contacts.mjs` (9-col phonebook + RFC 2425 UTF-8 byte-safe vCard 3.0), `contact-lookup.mjs` (warm-lead check before cold outreach), `linkedin-join.mjs` (zero-network `Connections.csv` join with exact/strong distinctive-token matching), `application-answers.mjs` (content-addressed SHA-256 versioning), `precheck-duplicate.mjs` (3-tier pre-apply dup check), `linkedin-mail-drop.mjs` (zero-auth `.eml`/`.mbox` alert ingestion bypassing LinkedIn 429s).

---

## 2. Honest Comparison: Shortlisted vs. `career-ops`

### 2.1 Feature Matrix

| Capability | Shortlisted (Today) | `career-ops` v2.0.0 | Edge |
| :--- | :--- | :--- | :--- |
| **Database & Portability** | PGlite (local Postgres) + Supabase sync, data move, demo profile | Flat Markdown/TSV + derived `node:sqlite` | **Shortlisted** |
| **Web UI & Onboarding** | Full Next.js 16 app, 4-step wizard, Daily Sprint, live activity, Demo Mode | Alpha `web/` (mirrors 46 files), Go TUI, CLI-first chat | **Shortlisted** |
| **Packaging & Updates** | Git, ZIP, Portable (bundled Node), Electron `.exe`/`.dmg`, rollback updater, release fragments | `npx init`, `update-system.mjs` (8.4k lines, git overlay) | **Shortlisted** |
| **LLM Execution** | Unified official SDK gateway (5 providers, JSON schema, thinking controls, cost calc) | Shells out to coding CLIs (0.76M–2.4M cached tokens/eval) + basic standalone scripts | **Shortlisted** |
| **LinkedIn Scraping** | `impit` true Rust JA3/JA4 TLS + patient 429 guard + `scraper_cooldowns` | `node:tls` cipher tuning (no GREASE) + guest HTML + `.eml` alert drop | **Shortlisted** (scraping) / **`career-ops`** (email alert bypass) |
| **Daily Habit / Triage UX** | Quick Triage, Apply Sprint, streaks, lives, XP, Apply Kit side panel | CLI triage string + Go TUI / Web Today view | **Shortlisted** |
| **Job Board / ATS Breadth** | 4 sources (LinkedIn, CareersFuture, RemoteOK, 3 ATSs: GH/Lever/Ashby) | 203 active providers + 60,181-row registry + hosted Map | **`career-ops`** (massive gap) |
| **Scraper HTTP Resilience** | Raw `fetch()` in `ats-boards.ts` & `remote-feeds.ts`; `impit` on LinkedIn only | Pinned `accept-encoding`, conn-scoping, host-family pacing, ETag cache, dead/empty board memory, truncation flags | **`career-ops`** |
| **Liveness & Anti-Staleness** | LinkedIn + CF; ATS hardcoded `return true`; RemoteOK/imported `unchecked` | 21 zero-token API checkers (`api404Authoritative`), Playwright fallback, conditional-clause guard, redirect guard | **`career-ops`** |
| **Dedup, Cross-Listing & Ghost Jobs** | ID + company/title cache; no SimHash or repost tracking | `listing_v1_` hash, 64-bit SimHash cross-listing, 3-constraint repost detector, confirm-at-employer | **`career-ops`** |
| **Company Intel** | **v2 dossier:** Wikidata, Brave/DDG/Startpage, Glassdoor, HN, 5-layer Reddit, GitHub org, ATS hiring | WebSearch prompt (5-query cap) + `company-history` (own responsiveness + repost churn) | **Shortlisted** (public intel) / **`career-ops`** (own history) |
| **Scoring & Evaluation** | Dual-mode (Fast Hire / Dream Hunter), code-clamped subscores & caps (`scoring.ts`) | Holistic 1–5 + two-pass JD-first importance (`inferred` cap) + separate confidence & legitimacy + SG pack + 14 compliance tables + `prescore` | **Tied on code caps; `career-ops` much richer on signal & honesty** |
| **Prompt-Injection & Privacy** | `evaluateJobFit` JD fence, PDF contact masking, `safe-fetch.ts` (DNS-rebinding TODO), `proxy.ts` host guard | `posting-guard` (HTML/CSS/invisible/9-lang), `U+200B` envelope, `clean-markers`, `pinnedLookup()`, `redactKey()`, outbound PII guard, CI coverage test | **`career-ops`** |
| **CV Fact Verification** | 3 checks (`unheld_target_title_claim`, `tenure_stack_fusion`, `missing_skill_leak`) + timeline/pinned healing | 8 check families (metric drift, inverted-default bullet drift, authorship conflation, scope tiers, associations, visibility masking) + `unverified` states | **`career-ops`** (huge gap) |
| **Story / Answer Provenance** | `answer_library` + `context_notes` + keyword matching | 4-state provenance (`user-cannot-confirm` never decays) + 4-outcome confirmation UI + `retracted-claims` gate | **`career-ops`** |
| **Voice / Anti-AI Writing** | Anti-AI prompt rules + `cleanAnswer` em-dash/preamble cleaner | 2-tier Voice DNA, deterministic `cv-voice` gate (source-aware CV allowlist), zero-LLM stylometry ruler | **`career-ops`** |
| **ATS & PDF Rendering** | PDFKit ~25 ms, live 1:1 studio, Letter-only (`612×792`) | Playwright HTML→PDF, `verify-ats` 8-check scorer, `competencies→skills` lint, ligature-off, `MIN_PAGE_FILL` 90%, `.overflow.pdf`, Letter/A4, Docker visual diff | **Shortlisted** (speed/studio) / **`career-ops`** (hygiene & QA) |
| **Follow-ups & Replies** | `follow_up_at`, `next_event_at`, `application_steps`, smart action (7d/5d/30d) | Paste email/invite classifier (Reject>Offer), `invite-evidence`, smart cadence w/ urgent escalation, AI-interviewer flag | **`career-ops`** |
| **Analytics & Calibration** | Habit heatmap, weekly bars, status breakdown, funnel counts | Outcome calibration (`separating/flat/inverted`), hop velocity (median+p75, right-censored), ATS vendor dead-channel detector, Wilson CI lift, JD term lift | **`career-ops`** |
| **Comp & Offer Prep** | `salary_min/max/currency/period` + floor cap | Bonus-stripping multi-locale parser, `salary_observations` (incl. `stated`), all-in comp, relocation tax, ROI calc, contract review companion | **`career-ops`** |
| **Contacts & Warm Intros** | Outreach note generator (LinkedIn/InMail/Referral) | Contacts phonebook + vCard 3.0 + warm-lead lookup + local LinkedIn `Connections.csv` join | **`career-ops`** |
| **Interview Suite** | Single-shot prep guide (`job_interview_prep`) | 4 audiences, panelist `.ics` parser, `stated_priorities` continuity, real vs practice boundary, debrief sync, red-flag + protected-grounds, take-home tracker | **`career-ops`** |
| **Eval Harness & Diagnostics** | Vitest unit tests + `local-db-smoke` + `demo-smoke` | 15 golden JDs w/ objective gates + `eval-evidence` + `doctor.mjs` (24 checks) | **`career-ops`** (LLM evals) |

### 2.2 Where Shortlisted Is Already Ahead (Protect These Strengths)
1. **True dual-mode Postgres database (PGlite / Supabase)** — relational integrity, real transactions, seamless export/restore, and zero file-corruption or `dir-lock` headaches.
2. **Direct Unified LLM Gateway (`web/src/lib/llm/gateway.ts`)** — official SDKs, structured JSON schemas, per-model reasoning-effort snapping, no silent cross-provider fallback, and predictable per-call cost (~3.3 calls per tailored resume vs. 0.76M–2.4M cached tokens per `career-ops` interactive CLI evaluation).
3. **True browser TLS impersonation (`impit`)** — Rust JA3/JA4 impersonation with persistent `scraper_cooldowns` beats `career-ops`'s pure `node:tls` cipher reordering ceiling.
4. **PDFKit ~25 ms typesetting & live studio** — no Chromium dependency, zero cold-start, true 1:1 editing, per-resume `theme_config` snapshots.
5. **Product polish & habit loop** — Daily Apply Sprint, Quick Triage, streaks/lives, Live Activity side panel, friendly Run Reports, Release Notes fragments, Demo Mode, and native Electron/Portable installers with rollback.
6. **Single-source TypeScript architecture** — `web/src/lib/` serves UI, API routes, and workers without duplicating files (unlike `career-ops/web/` mirroring 46 core files).

### 2.3 Weaknesses & Trade-offs in `career-ops` (Don't Copy Blindly)
- **Flat-file complexity tax:** Massive engineering effort goes solely toward compensating for having no database (`dir-lock.mjs` 1,095 L, `merge-tracker.mjs` 3,022 L, `tracker.mjs` 1,712 L, `reserve-report-num.mjs` 531 L, `tsv-formula-escape.mjs`, CRLF preservation, spreadsheet backups). Shortlisted avoids all of this via PGlite/Supabase.
- **Monolith sprawl:** `scan.mjs` (7,469 L), `update-system.mjs` (8,437 L), `verify-cv-facts.mjs` (6,280 L). Keep Shortlisted's ports modular and cleanly typed.
- **Hosted Map dependency & unintegrated registry:** The 60,181-row `employers/boards/` registry is not auto-scanned by `scan.mjs`—users pick companies manually, while broad discovery depends on the separate hosted `mcp.career-ops.org` service.
- **LLM CLI overhead & weak local models:** Interactive CLI prompts start at ~53K tokens *per turn*; `career-ops` itself notes 7B–8B local models cannot handle A–H schemas reliably.
- **Minor internal drift:** `docs/listing-fingerprint.md` claims 20 providers (60 actually emit `listingIdentity`); `liveness-api.mjs` bypasses `_http.mjs` in places; `templates/README.md` cites old signal numbers (10/16 vs. 12/17); `plugins/README` table lags `plugins-registry/` by 2 entries; `node:tls` cannot spoof GREASE/extension order.

---

## 3. Eight Core Engineering Principles to Adopt

1. **LLMs propose; deterministic code verifies.** Shortlisted already does this in `scoring.ts` (`finalizeJobScores`) and `resume-tailor-guardrails.ts` (`validateAndHealResume`). Extend the exact same pattern to CV facts, voice/AI-tells, reply classification, comp parsing, liveness, repost detection, and prompt-injection hygiene.
2. **Fail closed & make `unverified` a first-class state.** Every checker should distinguish `pass | warn | block | unverified` (plus `configMissing`). A parser failure, missing table, truncated board, or unreadable JD must *never* silently render as green.
3. **Asymmetric error semantics.** False `expired` hides real jobs forever; false `critical` rejects good fits; false `verified` fabricates resume claims; false `unlicensed`/`illegal` creates legal risk. Always bias deterministic checks toward `"uncertain — check"` on ambiguity.
4. **Epistemic provenance that never decays.** Numbers invented once in AI interview prep or drafts can cycle back into resumes as "facts." Track provenance explicitly and make `user-cannot-confirm` win permanently over heuristics.
5. **Two-pass anti-anchoring.** When scoring requirements, judge how important a JD requirement is *before* looking at the candidate's resume, and cap inferred (non-JD-stated) requirements below `high`/`critical`.
6. **Neutral missing data.** Unknown salary, unstated sponsorship, and missing culture reviews must stay `unknown`/`neutral`—never silently defaulting to `3/5` or training-data guesses.
7. **Derive coverage rules instead of hand-maintaining lists.** Hand-kept rosters always drift. Write structural Vitest tests that scan Shortlisted's prompt builders and DB tables automatically (just as Shortlisted already does for `MOVE_TABLES` and `palettes.ts`).
8. **State heuristic limits honestly.** Document known blind spots (e.g., `cannot_catch` ATS glyph fragmentation, 5-char privacy floor, non-JS pages) so neither developers nor users mistake a heuristic check for a guarantee.

---

## 4. Detailed Implementation Blueprint for Shortlisted

Organized by priority tier (**P0 → P3**), mapped directly to Shortlisted's exact files and architectural conventions (pure TS modules in `web/src/lib/`, Vitest unit tests, `MOVE_TABLES` + `CHANGE_TABLES` + PGlite-safe migrations for new tables, Sonner toasts, and semantic theme tokens).

---

### P0 — Trust, Fact Integrity, Security & Zero-Waste Liveness

#### 1. Deterministic Fact Gate v2 (`verify-cv-facts.mjs` → `web/src/lib/resume-tailor-guardrails.ts`)
- **Current gap in Shortlisted:** `resume-tailor-guardrails.ts` currently enforces 3 excellent checks (`unheld_target_title_claim`, `tenure_stack_fusion`, `missing_skill_leak`) plus timeline/hidden/pinned/`always_include` healing. It does **not** yet catch fabricated/drifted metrics, subtle verb inflation, delegated/team authorship conflation, or structured entity/date swaps.
- **What to build (split into cohesive modules under `web/src/lib/cv-guard/`):**
  1. `metrics.ts` — Normalize Unicode digits, spelled-out English numbers (`"forty engineers" → "40 engineers"`), hyphenated compounds, currencies/ISO codes, `k/m/b/lakh/crore`, perf units (`ms`, `QPS`, `RPS`, `KB–TB`). Use a **lazy noun modifier window (`4` tokens)** so `"15+ years scaling teams"` binds `15 years`, not `15 teams`. Support **range endpoint borrowing** (`"from 30 to 60%"` claims both). Add clause-scoped carve-outs for forward-looking plan text (cover letters) and disclosed JD requirement citations.
  2. `bullet-drift.ts` — **Inverted default (highest ROI check):** Anchor each tailored bullet to its highest-overlap source bullet in `base_resume` (excluding the bullet's own opening verb from anchor scoring so a verb cannot vouch for itself). Flag any clause-opening predicate word absent from the anchor (after inflection folding) unless present in user-configured `allow_swaps` (e.g. `"used -> led"`). Distinguish `certain` (block/repair) vs. `ambiguous` (warn).
  3. `authorship.ts` — Catch delegated/team authorship conflation: source mentions `vendor/agency/contractor/teammate/our team/co-built/co-authored` + delegation verb (`commissioned/oversaw/managed/coordinated`), tailored bullet drops the third party and claims sole execution (`built/coded/engineered/authored/wrote`).
  4. `scope-tiers.ts` — Clause-scoped 3-tier verb hierarchy (`participation` → `execution` → `ownership`, guarding `"led to"` and job titles).
  5. `associations.ts` — Catch client-as-employer conflation (unmatched employer appears after `"client/customer"` in source), employment date drift, title-to-employer swap, degree-school swap, graduation year drift, and cross-role metric-context borrowing.
  6. `visibility.ts` — Enforce existing `hidden` flags as source-masking too (ensure hidden roles/projects cannot even vouch for claims in other bullets). Add `unverified` diagnostic codes when parsing fails rather than silently returning `passed: true`.
- **Where to hook:** Stage 2.5 in `customize-resumes.ts`, `POST /api/jobs/[job_id]/customize-resume`, `tailor-assist`, cover letter generation, and Tailored Resume Studio "Check my edits" (`JobFitPanel.tsx`).
- **Effort:** M (2–4 focused PRs). **Schema impact:** None (optional `allow_swaps` / `allow_facts` JSONB on `base_resume.tailoring_preferences`).

#### 2. Prompt-Injection Guard & Canonical Untrusted Envelope (`posting-guard.mjs` + `untrusted-input.mjs` + `clean-markers.mjs` → `web/src/lib/security/`)
- **Current gap in Shortlisted:** `evaluateJobFit` in `web/src/lib/llm.ts` (lines 421, 508) already fences the JD with text instructions, **but** no deterministic sanitizer strips invisible chars/tag chars/hidden CSS before LLM calls, forged closing markers aren't broken, and other prompt builders (`customize-resumes`, `cover-letter`, `outreach`, `interview-prep`, `screening-answer`) should be systematically covered and test-verified.
- **What to build:**
  1. `web/src/lib/security/clean-markers.ts` (~80 LOC): Dependency-free pre-save & pre-prompt sanitizer stripping zero-width fillers, bidi overrides (`U+202D/202E/2066–2069`), soft hyphens, and Unicode tag chars (`U+E0000–E007F`), with single-joiner carve-outs inside emoji/Arabic/Indic runs so real names and text aren't mangled.
  2. `web/src/lib/security/posting-guard.ts`: Detect hidden HTML/CSS (`display:none`, `visibility:hidden`, `opacity <= 0.01`, `font-size <= 1px`, `color:transparent`, `clip`/`clip-path`, off-canvas, zero-size overflow), still scan tiny-font text for injection patterns, flag mixed-script homoglyphs (Latin+Cyrillic/Greek), and run ~25 instruction-shaped regexes across major languages (`ignore-prior`, `fake-role-marker`, `score-steering`, `prompt-exfil`, `command-injection`, `sensitive-file-reference`). **Key rule:** only targeting classes (`instruction`, `tampering`, `tag-chars`, `homoglyph`) trigger `flagged`—ordinary hidden page furniture stays `clean` to prevent alert fatigue.
  3. `web/src/lib/security/untrusted-input.ts`: Single helper wrapping every external string (`description`, scraped company pages, pasted recruiter emails, `.ics` descriptions, Reddit/HN snippets) and inserting `U+200B` inside forged delimiter tags.
  4. **Deterministic persistence:** Store `integrity_status` (`clean` | `flagged`) and `integrity_classes` (`text[]`) directly on `jobs` (never trust the LLM to echo Block G integrity!). Surface a calm subtle warning badge in `MatchCard` / `JobDetailView` when flagged.
  5. **CI coverage invariant (`untrusted-content.test.ts`):** Vitest test scanning every prompt-builder file that touches job/external text and asserting it invokes `wrapUntrustedInput()` / `guardPosting()`.
- **Effort:** S–M. **Schema impact:** 2 nullable columns on `jobs` (`integrity_status`, `integrity_classes`).

#### 3. 4-State Story & Answer Provenance + 4-Outcome Confirmation UI (`story-provenance-check.mjs`)
- **Current gap in Shortlisted:** `answer_library`, `job_screening_questions`, `base_resume.context_notes`, and `job_interview_prep` (STAR stories) do not distinguish user-verified metrics from AI-synthesized figures. Once an LLM invents or rounds a metric in an interview answer or screening draft, saving it to `answer_library` launders it into "truth" for future applications.
- **What to build:**
  1. Add `provenance` enum (`source_cv` | `user_stated` | `derived_unverified` | `user_cannot_confirm`) + optional `provenance_date` / `evidence_quote` to `answer_library` and STAR story records.
  2. **Hard non-decay invariant:** `user_cannot_confirm` is checked FIRST on every read—even if a heuristic later finds the same number in `base_resume`, it stays narrative-only and figures are masked as `[confirm figure]` when formatting answers.
  3. **4-Outcome Confirmation Modal** (when surfacing a `derived_unverified` number): never ask *"Is 42% correct? [Yes/No]"* (invites guessing). Present the claim plainly with four choices: **(a)** Confirm as stated, **(b)** Enter the correct figure, **(c)** Mark narrative-only (drop the number), **(d)** "I don't know" (permanently sets `user_cannot_confirm`).
  4. Cross-check `answer_library` / screening answers against `base_resume` using the same `metrics.ts` matcher from P0 #1.
- **Effort:** S–M. **Schema impact:** Columns on `answer_library` (mirrored in PGlite-safe migration).

#### 4. Two-Rung Liveness Engine (`liveness-api.mjs` + `liveness-core.mjs` → `web/src/lib/scraper/liveness/`)
- **Current gap in Shortlisted:** Direct inspection of `web/scripts/job-manager.ts` shows:
  - Lines 108–111: `greenhouse`, `lever`, and `ashby` **always return `true`** without checking whether the posting is still live.
  - Lines 115–117: `remote_ok` and `imported` jobs return `"unchecked"` forever.
- **What to build:**
  1. **Rung 1 — Zero-token ATS & API checkers (`liveness/api.ts`):** Add real checks for Greenhouse (`boards-api`), Ashby (org-level board cache per run), Lever (with **`api404Authoritative: false`** because confidential/internal roles 404 publicly!), SmartRecruiters (`posting.active` boolean, `api404Authoritative: false`), Workable, Workday (inspect `403` JSON body for withdrawn text!), CareersFuture (existing), RemoteOK (`404` or missing ID in feed), Atlassian (check list page, not 200 detail page), and HiBob (verify tenant board returns 200 before calling a 404 closed).
  2. **Rung 2 — Generic HTML/URL classifier (`liveness/classify.ts`):** Asymmetric caution (401/403/429/5xx, bot challenges, Cloudflare interstitials, pages <300 chars → `null` / inconclusive, never closed). Add **conditional-clause guard** (`opensTimeOrConditionClause` so *"until the position has been filled"* never marks an open role dead!) and **redirect-off-posting guard** (detecting trailing UUID/`\d{5,}` job ID lost on redirect + `<60%` title token match on landing page).
  3. Record conclusive verdicts with `liveness_reason` (`http_gone`, `expired_url`, `expired_body`, `api_withdrawn`, `redirected_to_landing`) for transparent Run Report notes.
- **Effort:** S–M. **Schema impact:** Optional `liveness_reason` text col on `jobs` (or reuse `last_checked` + metrics).

---

### P1 — High-Impact Discovery, Evaluation, Workflow & Quality Upgrades

#### 5. Authoritative `listing_key`, 64-bit SimHash Cross-Listing & 3-Constraint Repost / Ghost-Job Detector
- **Sources:** `listing-fingerprint.mjs`, `fingerprint-core.mjs`, `detect-reposts.mjs`.
- **Where:** `web/src/lib/scraper/fingerprint.ts`, `web/src/lib/scraper/reposts.ts`, `web/src/lib/scraper/supabase-utils.ts`.
- **What to build:**
  1. `listing_key` = `listing_v1_` + SHA-256 of `JSON.stringify(["listing-fingerprint", 1, provider, board_slug, posting_id])` (partial/missing triples store `null` so nulls never collide). Eliminates branded-domain / tracking-param duplicates (`gh_jid`, `?source=`).
  2. `jd_simhash` = 16-hex-char **64-bit SimHash over 3-token shingles** (skip `<200` chars or `<3` tokens; split 32-bit `hi/lo` ints + 64 KB `POPCOUNT16` LUT; threshold `0.92` ≈ `<= 5/64` bits differ, 90-day window). Flags probable cross-listed agency reposts hiding employer names!
  3. **3-constraint repost / ghost-job flag** on `jobs` (`repost_count`, `first_seen_at`): count a repost only when **(a)** `span >= 1 day` (same-day = sibling req, NOT repost), **(b)** exact sorted unique word-set `titleIdentityKey` match (keeps `UK` ≠ `US`, `C++` → `cpp`, `C#` → `csharp`), and **(c)** same `sourceHost` (cross-board = duplicate, NOT repost). Surface a calm *"Reposted N times in 90d"* pill in `MatchCard` / `JobDetailView` (observation, not accusation).
- **Effort:** S–M. **Schema impact:** `listing_key`, `jd_simhash`, `first_seen_at`, `repost_count` on `jobs`.

#### 6. Hardened Scraper HTTP Layer, Expanded ATS Providers & Confirm-at-Employer Cascade
- **Sources:** `providers/_http.mjs`, `_connection-scope.mjs`, `_host-pacing.mjs`, `_http-cache.mjs`, `dead-boards.mjs`, `empty-boards.mjs`, `lib/board-truncation.mjs`, `verify-portals.mjs`, `discover-ats.mjs`, `confirm-at-employer.mjs`, `employers/boards/`, `lib/title-filter-conflicts.mjs`.
- **Current gaps found in Shortlisted's code:**
  - `web/src/lib/scraper/ats-boards.ts` supports only **3** ATSs (Greenhouse, Lever, Ashby) with raw `fetch()`, no board-owner verification, no conditional caching, no host pacing, and no truncation signaling.
  - `web/src/lib/scraper/remote-feeds.ts` uses raw `fetch()`, substring `desc.includes(q)` (line 219) and `normTitle.includes(tech)` (line 212), and hardcodes `salary_currency: "USD"` whenever RemoteOK has numbers (line 253).
- **High-leverage additions (phased, pure TS, zero Chromium):**
  1. Shared `scraperFetch()` (`web/src/lib/scraper/http.ts`): pin `accept-encoding: gzip, deflate, br`, separate error-body cap (`256 KB`), `Retry-After` numeric-first parsing, non-retryable blocklist (`cf-mitigated`, blocked IP, too-large, timeout), host-**family** AIMD pacing (`greenhouse` ~6 req/s, 403 treated as rate limit), and ETag/`304` cache keyed on `method + url + all headers` (auth/cookies stripped).
  2. **Board health & ownership:** Exact canonical token-equality check on ATS board owner name before adopting a discovered slug (`Mercury` ≠ `Mercury Systems`, ignoring SmartRecruiters' fake-200 `totalFound: 0`); dead-board memory (retire only after 3 consecutive real first-page `404`s, jittered ±25% 30-day recheck); `partial` truncation flag distinct from `ok`/`failed`.
  3. **High-value new zero-token providers (target Shortlisted's sweet spot first):**
     - *ATS boards:* Workable, SmartRecruiters, Recruitee, Breezy, Personio, Teamtailor, Pinpoint, Workday (CXS API + facet split — note `impit` handles Workday's TLS fingerprint cleanly without `node:tls` hacks!), Oracle Cloud, BambooHR (note: skip Rippling auto-scraping unless user explicitly opts in, due to ToS restrictions noted in `employers-pick.mjs`).
     - *SEA / Global / Remote:* JobStreet (SEEK API), Glints (public GraphQL), TechInAsia (Algolia), Himalayas, Remotive, WeWorkRemotely, Jobicy, HN Who's Hiring.
     - *Static board picker:* Optionally bundle a curated read-only index of top tech companies (or allow importing from `career-ops`'s CC-BY-4.0 `employers/boards/` NDJSON with attribution!) for instant slug autocomplete in Settings → Direct ATS Companies.
  4. **Confirm-at-employer cascade (`web/src/lib/scraper/confirm-employer.ts`):** When a LinkedIn/RemoteOK job is viewed or about to be applied to, offer a 1-click *"Find direct company posting"* action resolving known boards → slug probe → Dice/contained title match (`>= 0.8`). Applying directly avoids aggregator stalls and double-submission issues.
  5. **Filter conflict check (`title-filter-conflicts.ts`):** Warn in Settings → Job Search when a negative keyword/dealbreaker silently blocks a positive search query (e.g., `"intern"` killing `"internal tools"`).
  6. **Quick fix in `remote-feeds.ts`:** Swap `desc.includes(q)` / `normTitle.includes(tech)` to `hasWordBoundaryMatch`, and don't force `USD` blindly when a currency hint exists in the description.
- **Effort:** M–L (incremental: start with `http.ts` + 4–5 ATSs + RemoteOK fix).

#### 7. Deterministic Reply & Invite Classifier + Human-Approved Proposal Card
- **Sources:** `reply-matcher.mjs`, `lib/invite-evidence.mjs`, `invite-match.mjs`, `paste-reply.mjs`.
- **Where:** `web/src/lib/replies/{matcher,invite-evidence,constraints}.ts`, `POST /api/replies/analyze`, drawer/modal on `/jobs/applied` (and Home quick-paste).
- **What to build (zero LLM cost, zero Gmail OAuth!):**
  - User pastes an email (or `.ics` invite) → app matches against active applications (company + corporate-form stem + domain + role, temporal exclusion rejecting applications submitted *after* email date, fail-closed `ambiguous` handling, **company-wide rejection** detection when multiple roles at one employer exist).
  - **Classification priority:** Noise → **Rejected BEFORE Offer** (so *"unable to offer"* never misclassifies!) → Offer → Strong `inviteEvidence` (`score >= 4 && (strong > 0 || direct)`) → Auto-confirmation → Need Action → Interview → Responded.
  - **Bonus extractions:** Platform detection (**explicitly flagging AI interviewers** like `Alex`/`Apriora` vs multi-modal `HireVue`), constraint badges (`[constraint:no-ai]`, `recorded`, `camera-required`, `test-link`, `panel`), and a **3-question clarification email draft** (reporting line, 3-month deliverables, full scope—only asking what's missing).
  - **Safe UX:** Proposal card lets user confirm the update (stage, `next_event_at`/`label`, contact info) with optimistic check + Sonner Undo toast. Zero auto-mutation.
- **Effort:** M. **Schema impact:** None for v1!

#### 8. Smart Follow-up Cadence Engine
- **Sources:** `followup-cadence.mjs`, `followup-seed.mjs`.
- **Where:** `web/src/lib/followups/cadence.ts` (upgrade existing `getNextAction()` in `web/src/lib/application-steps.ts`).
- **What to build:**
  - Role-stage cadences: `Applied` (first 7d, subsequent 7d, max 2 nudges → mark `cold`), `Responded`/`Assessment` (1d/3d), `Interview` (thank-you 1d, subsequent 3d).
  - **Repliable-contact escalation:** If a non-`noreply` email or named recruiter/HM exists on the application, escalate overdue post-reply rows to `urgent` (distinct from `overdue` on silent `Applied` rows).
  - One-click pin override (`follow_up_at` + reason) and quiet-row dismissal.
- **Effort:** S. **Schema impact:** None (reuses `follow_up_at` and `application_steps`).

#### 9. Two-Pass Evidence-Weighted Evaluation, Neutral Missing Data & Outcome Calibration
- **Sources:** `modes/oferta.md`, `lib/score-action.mjs`, `lib/eval-evidence.mjs`, `prescore.mjs`, `calibrate.mjs`, `funnel-velocity.mjs`, `analyze-patterns.mjs`.
- **Where:** `web/src/lib/scoring.ts`, `web/src/lib/llm.ts`, `web/src/lib/analytics.ts`, `web/src/components/analytics/`.
- **What to build:**
  1. **Separate 4 orthogonal signals:** `fit_score` (0–100) · `action` (`strong_apply`/`apply`/`consider`/`skip`) · `evidence_confidence` (`high`/`medium`/`low` + up to 3 concrete `confidence_gaps`) · `legitimacy_tier` (`high_confidence`/`caution`/`suspicious`). Don't mash them into one opaque number.
  2. **Two-pass requirement table in `evaluateJobFit`:** Ask the model to output requirements with `{ requirement, importance: critical|high|meaningful|preferred|low_signal, signal_type: stated|structural|inferred, jd_quote }` **first**, then match against the resume. Enforce in `scoring.ts` (code, not prompt!) that **`inferred` rows can never be `critical` or `high`**, and `hard_stops` require verbatim JD quotes (especially for `no_sponsorship`).
  3. **Neutral unknown data & post-hoc sanitizer (`eval-evidence.ts`):** When a JD lacks salary or culture info, never let the model drag score down or invent market pay—tag `unknown`, clamp accordingly, and align the displayed recommendation strictly to code rules.
  4. **Zero-LLM `prescore` pre-filter (optional cost saver):** Before sending scraped jobs to `score-jobs.ts`, apply `prescore.mjs`'s 3 threshold-invariant fail-open rules: `UNKNOWN_SCORE = 4`, skip only with a `dominantNegative` signal, and comp alone never vetoes.
  5. **Closed-loop Analytics upgrades (`/analytics`):**
     - **Score Calibration Card:** Bucket completed applications by score band (`<50`, `50–64`, `65–79`, `>=80`), enforce `min-band-n = 5` floor (withhold % below floor!), and show verdict: `separating` / `flat` / `inverted` / `insufficient`.
     - **Funnel Velocity Card:** Median + p75 days per hop (`Applied → Responded → Interview → Offer`, `Applied → Rejected`) excluding manual backfills/0-day catch-ups, plus right-censored *"still waiting"* counts.
     - **Source & ATS Vendor Dead-Channel Detector:** Leave-one-out check flagging any board/ATS vendor (`n >= 8`, share `>= 25%`, gap `>= 10pp`) producing zero interviews. Pair with **Wilson 95% CI** role-family interview lift (require `n >= 20`, `>= 2x` lift before suggesting a pivot).
- **Effort:** M. **Schema impact:** Optional `evidence_confidence`, `legitimacy_tier`, `requirements_table` in existing `jobs.score_breakdown` JSONB (zero migration!).

#### 10. Source-Aware Voice Gate, Stylometry Ruler & PDF/ATS Hygiene
- **Sources:** `cv-voice.mjs`, `writing-profile.mjs`, `voice-dna.template.md`, `ats-payload.mjs`, `modes/cover.md`, `generate-pdf.mjs`, `templates/ats-rules.yml`.
- **Where:** `web/src/lib/cv-voice.ts`, `web/src/lib/writing-profile.ts`, `web/src/lib/pdf.ts`, `web/src/components/cover-letter/`.
- **What to build:**
  1. **Source-aware AI-tell gate (`cv-voice.ts`):** Flag ~27 classic AI buzzwords (`delve`, `tapestry`, `pivotal`, `spearheaded`, `leveraged`, `proven track record`, `results-driven`, `cutting-edge`, etc.), em-dashes (outside date ranges), connectors (`resulting in`, `thereby`, `enabling seamless`), and `4+` consecutive `<Verb>ed` bullet openers—**while allowlisting words already present in `base_resume`** (so you never nag a user about their own phrasing).
  2. **2-Tier Voice DNA:** Keep anti-slop rules everywhere (resumes + letters + screening answers), and apply conversational rhythm rules (contractions, plain openers, direct I/you) *only* to letters/outreach/screening answers—never resumes.
  3. **Zero-LLM Stylometry Ruler (`writing-profile.ts`):** Let users optionally paste 1–3 past emails/cover letters/posts in Settings → Saved Answers / Writing Style; compute sentence mean/max, contraction rate, and first-person rate to warn gently when generated prose drifts (`>1.25×` longest sentence, `>1.15×` mean, `<0.5×` contractions).
  4. **Human-only ATS lints (`ats-lint.ts`):** Report (never auto-edit) `employer-in-role` (agency trap), `parenthetical-in-company`, and `multiple-date-ranges` in Resume Studio / Job Fit.
  5. **PDFKit hygiene (`web/src/lib/pdf.ts`):**
     - **A4 vs. Letter toggle** (auto-defaulting A4 for Singapore/EU/UK/APAC/AU instead of hardcoded `612×792` Letter!).
     - **`MIN_PAGE_FILL = 0.9`** warning on 1-page resumes (too sparse looks weak) and **non-destructive overflow** (never silently replace a saved 1-page PDF with an accidental 2-page spill).
     - Verify PDFKit emits zero `fi`/`fl` ligatures that break legacy ATS text search; test real extraction with `pdftotext` or `pdf.js` in Vitest.
  6. **Optional 4-Prompt Angle Gate on Cover Letters:** Offer quick optional pills before generating (*Why this role? / Biggest problem I'd solve? / First 90-day approach / Tone*)—just like `cover.md` Step 6—because human angles destroy generic AI letters.
- **Effort:** S–M. **Schema impact:** Optional `writing_samples` / `writing_profile` on `app_settings` or `base_resume`.

---

### P2 — High-Value Differentiators (Comp, Contacts, Singapore Pack, Interviews & Security)

#### 11. Multi-Source Salary Observations (`stated`!), Bonus-Stripping Parser & All-In Comp Comparator
- **Sources:** `lib/comp-fields.mjs`, `providers/_salary-text.mjs`, `salary-gap.mjs`, `all-in-comp.mjs`, `negotiation-roi.mjs`.
- **What to build:**
  - Upgrade scraper salary parsing (`web/src/lib/scraper/salary.ts`): strip signing/annual bonuses & `"401(k)"` before extracting base ranges, handle unit inheritance (`$90,000 - 120k` → `$90k–$120k`), Indian lakhs (`12,00,000`), Swiss apostrophes (`120'000`), CJK `万`/`N薪`, `"annual review"` guard, and explicit `comp_type` (`base|total|ote`) + `comp_source` (`jd_stated|estimate|none`). Never compare mismatched or `UNKNOWN` currencies.
  - New `salary_observations` table (`MOVE_TABLES` + `CHANGE_TABLES`): tracks `desired`, `advertised`, `actual`, and **`stated`** (what you verbally told the recruiter in Round 1!) with trust ranking so you never contradict your own anchored number in Round 3. Surface `stated` inside `InterviewPrepModal`.
  - Pure TS **All-In Comp Comparator** inside Offer-stage applications (`base + bonus + match + PTO value + equity - commute`), printing `notGiven` instead of inventing missing perks.
  - **Negotiation ROI calculator** gated on same-sentence resume proof (never guessing wages or frequencies).
- **Effort:** S–M. **Schema impact:** New `salary_observations` table.

#### 12. Contacts Phonebook, Warm-Lead Banner & Local LinkedIn `Connections.csv` Join
- **Sources:** `contacts.mjs`, `contact-lookup.mjs`, `linkedin-join.mjs`, `docs/LINKEDIN_JOIN.md`.
- **What to build:**
  - New `contacts` table (`MOVE_TABLES` + `CHANGE_TABLES`): links recruiters, hiring managers, peers, interviewers, and internal referrals to companies/`jobs`.
  - **Warm-lead check** on Job Details / Outreach Drawer: surfaces prior contacts at the same company (corporate-form-aware exact match, never fuzzy) *before* generating a cold LinkedIn note.
  - **Zero-network LinkedIn `Connections.csv` import** (browser-local or server-side, never uploaded to any AI): `exact` / `strong` distinctive-token matching (`Epic Systems` ≠ `Epic Games`, `GE` ≠ `GE Inc`) against target companies and active applications, outputting prefilled 2nd-degree search links (never fetched). Operational-only—never affects fit score.
  - Optional **vCard 3.0** export (`FN: Name (Company type)`) with RFC 2425 UTF-8 byte-safe folding.
- **Effort:** M. **Schema impact:** New `contacts` table.

#### 13. Singapore Market Intelligence & Zero-Fetch Compliance Data Packs
- **Sources:** `modes/sg/`, `templates/*.yml`, `check-table-freshness.mjs`.
- **What to build (huge fit for Shortlisted's Singapore roots!):**
  - When target location is Singapore (opt-in region pack):
    - Normalize compensation as **`S$/month` base** (`× 12 + AWS + variable`), never mixing monthly SGD with annual USD.
    - Flag **CPF** mentions accurately (17%/20% citizen/PR only—warn if JD assumes CPF for pass holders).
    - Configurable **EP qualifying salary check** (user-editable threshold—never hardcoded!) + `S Pass` quota/levy caution on senior JDs + `COMPASS` note.
    - Cross-check LinkedIn/Direct Singapore listings against **MyCareersFuture** (14-day FCF window + salary-range consistency).
    - Distinguish explicit `"Singaporean/PR only"` / `"no sponsorship"` (hard stop, verbatim quote) from neutral silence.
  - General **Compliance Data Pack architecture** (`web/src/lib/compliance/*.json`): strict `data-not-instructions` schema (`jurisdiction`, `effective`, `as_of`, `official_source.url`, `lawful_screening_contrast`, mandatory `"never assert unlawful"` phrasing). Seed SG (MOM/TAFEP) first, plus `agency-licensing`, `ai-screening-disclosure`, `prohibited-content`, and `protected-grounds` for global users. Add a Vitest freshness check echoing `check-table-freshness.mjs`.
- **Effort:** S–M. **Schema impact:** None.

#### 14. Stateful Interview Suite Upgrades & Take-Home Assessment Tracker
- **Sources:** `modes/interview/*.md`, `modes/interview-redflag.md`, `panelist-roles.mjs`, `ics-interview.mjs`, `plan-ics.mjs`, `assessment-log.mjs`.
- **What to build:**
  - Upgrade `job_interview_prep` from a static 1-shot guide to a **multi-round workspace**:
    - Audience selector (`Recruiter screen` / `Hiring manager` / `Technical peer` / `Panel`).
    - Paste `.ics` invite → `ics-interview.ts` extracts timezone-safe event time (into `next_event_at`), meeting link, attendees → `panelist-roles.ts` labels decision-makers vs. peers/privacy/recruiters.
    - Round-to-round **`stated_priorities`** (verbatim interviewer quotes from real rounds carried into the next round's prep) and `~~old~~ **new**` fact correction log.
    - Strict **`real` vs `practice` boundary:** company red-flag scoring (`0–10` across interviewer turns only + `protected-grounds` check) **only** runs on real rounds, never mock practice.
    - One-click **prep calendar `.ics` export** (`plan-ics.ts`) with deterministic UIDs and 60–90 min rest buffer.
  - New `job_assessments` table (`MOVE_TABLES` + `CHANGE_TABLES`): `kind` (`skills-test | take-home`), offset-ISO `deadline`, `deliverable`, `submitted_at`, `proof`, overdue / `<= 48h` badge on Home & Applied, plus **`[constraint:no-ai]` hard stop** that outputs requirements/checklist only and refuses to draft deliverables.
- **Effort:** M. **Schema impact:** Extend `job_interview_prep` JSONB + new `job_assessments` table.

#### 15. Network & Privacy Hardening, Golden-Set Evals & Diagnostics Panel
- **Sources:** `lib/egress-proxy.mjs`, `lib/redact-key.mjs`, `lib/privacy-guard.mjs`, `docs/PRIVACY.md`, `web/src/lib/core/origin-guard.mjs`, `eval-golden.mjs`, `doctor.mjs`.
- **Concrete fixes directly identified in Shortlisted's code:**
  1. **Close DNS-rebinding TOCTOU in `web/src/lib/net/safe-fetch.ts`** (which explicitly notes this limitation at lines 13–15!): reject dual-answer (public+private) DNS responses and pass pre-vetted IP via a custom lookup/agent (`pinnedLookup()` pattern) so connect-time IP matches validation-time IP.
  2. **Add `redactKey()` in `web/src/lib/llm/gateway.ts`** — run `text.split(apiKey).join("[REDACTED]")` *before* logging or truncating error bodies from `openai_compatible` gateways (catches 200-OK error payloads echoing keys without leaking partial-key suffixes).
  3. **Harden `web/src/lib/security/request-guard.ts`:** in `parseAllowedHosts()`, reject wildcard/dangerous values (`0.0.0.0`, `::`, `fe80::`, `off`, `false`, `no`, `0`); reject userinfo smuggling (`[::1]@evil.com`) and canonicalize IPv6 hostnames. (`proxy.ts` already properly checks Host on HTML routes—keep that!)
  4. **Opt-in Outbound LLM Privacy Guard:** Optional Settings toggle allowing users to declare exact sensitive values (current salary, phone, personal handle, home address; 5-char floor) blocked from leaving to third-party LLM providers, returning key-path-only errors (never echoing the value) with explicit two-step override.
  5. **Golden-Set Eval Harness (`web/scripts/eval-golden.ts`):** 15–20 synthetic JDs (direct match, adjacent pivot, junior downgrade, prompt-injection attack, ghost/evergreen role, missing salary, SG EP/CPF/FCF case) with offline snapshot replay + objective hard gates. Essential for safely testing cheaper/newer models in `modelCatalog.ts`!
  6. **Read-only Diagnostics Panel (`Settings → Data / Diagnostics`, `doctor.mjs` pattern):** One-click copyable (redacted) JSON showing DB mode/size/migrations, Node & `impit` status, active `scraper_cooldowns`, stale runs, orphaned `customized_resumes`, last backup age, and LLM target health—dramatically simplifies GitHub issue triage.
- **Effort:** S–M. **Schema impact:** None (optional `privacy_protected` JSONB in `app_settings`).

---

### P3 — Strategic Later Enhancements

| # | Feature | Source | Why Wait Until P0–P2 |
| :--- | :--- | :--- | :--- |
| 16 | **Pre-Apply Preflight Gates & Answer Versioning** (`content_hash` + collapsed history on `job_screening_questions`, company+domain blacklist suffix, cross-channel agency double-sub warning, repeat-ATS reminder e.g. Workday profile drift) | `modes/apply.md`, `application-answers.mjs`, `precheck-duplicate.mjs` | High polish once core verification + reply classifier ship. |
| 17 | **Offer / Contract Reading Companion** (paste offer PDF/text → describe-never-judge clause walk, 10-category notable absences, Case A/B deltas vs archived `jobs.description`, statutory covenant context, draft-only reply) | `modes/offer-prep.md`, `restrictive-covenants.yml` | Valuable at offer stage; narrow audience frequency. |
| 18 | **Zero-Auth LinkedIn Email Alert Drop** (paste or drop `.eml`/`.mbox` alert emails → canonical `/jobs/view/{id}`, bounded MIME/base64 CJK decoding, bypasses LinkedIn 429s completely!) | `linkedin-import.mjs`, `lib/linkedin-mail-drop.mjs` | Amazing backup channel if LinkedIn tightens rate limits further. |
| 19 | **External Proof & Skill Evidence** (`github-evidence` + `skill-proof-core`: `STRONG/PARTIAL/NO EVIDENCE/UNABLE TO VERIFY`, never sums PRs+commits) + **JD Term Lift & Upskill Matrix** (Laplace-smoothed `log2` lift + `(5 - score)` skill gap rollup) | `github-evidence.mjs`, `skill-proof-core.mjs`, `interview-jd-terms.mjs`, `upskill.mjs` | Great differentiator for engineering users; needs steady application volume first. |
| 20 | **Role Change Radar** (re-scrape diff flagging `"Salary no longer stated"` / `"Work arrangement changed"` via bounded DP diff) | `role-change-radar.mjs`, `lib/role-change-compare.mjs` | Requires periodic re-fetching of already-applied job descriptions. |
| 21 | **Company History 2-Axis Card** (responsiveness `silent-on-you` / `mixed` / `responded-before` w/ right-censored 28d window + repost churn rollup over existing `jobs` rows) | `company-history.mjs` | Very small SQL rollup; bundle cleanly with P1 #5 reposts. |
| 22 | **AI-Export Intake Prompt + Hash-Keyed Re-Upload Diff Ledger + HM Audit + Human-Gated Retro** | `docs/INTAKE_AI_EXPORT.md`, `intake.mjs`, `modes/pdf/hm-audit.md`, `learn.mjs` | Nice-to-have depth after P0 fact gate + provenance UI mature. |

---

## 5. What NOT to Copy (Explicit Scope Guardrails)

1. **Flat Markdown/TSV as primary store** — Shortlisted's PGlite/Supabase + `MOVE_TABLES` + `CHANGE_TABLES` architecture is strictly superior for a fullstack desktop/web app. Do not copy `dir-lock`, `tracker.mjs`, `merge-tracker.mjs`, or TSV ledgers.
2. **8,400-line `update-system.mjs` manifest/overlay/re-exec engine** — Shortlisted's `scripts/updater.mjs` (5-step rollback) + Portable atomic swap + Electron auto-updater + `release-notes/next/` fragments already fit the product better.
3. **Go TUI (`dashboard/`) or Plugin Marketplace (`plugins-registry/`)** — Premature ecosystem overhead for a focused single-user web/desktop app.
4. **Playwright HTML→PDF as the default resume renderer** — Keep PDFKit (~25 ms, zero Chromium footprint, instant live preview). Only revisit if users explicitly demand HTML/CSS layouts PDFKit cannot draw.
5. **Automated browser form filling in core (`modes/apply.md`)** — Fragile against ATS DOM churn (Ashby literally rejects Playwright submissions as spam; Lever triggers hCaptcha). Shortlisted's side-by-side **Apply Kit** (copyable vault facts + Q&A + cover letter + PDF) gives 80% of the speed with 0% of the fragility.
6. **Hardcoded statutory floors (minimum wage, EP thresholds, tax slabs)** — Follow `career-ops`'s own discipline: keep statutory context configurable or prompt-advisory with `as_of` dates and `"ask your lawyer"` framing.
7. **23-language mode forks before demand exists** — Keep Shortlisted's core English + clean locale-aware helpers (currency, A4/Letter, Unicode word boundaries, CJK-safe tokenization) so i18n stays cheap later.

---

## 6. Recommended Phased Roadmap

### Top 5 "Weekend Wins" (Highest ROI Per Line of Code)
1. **`clean-markers.ts` + `redactKey()` + `request-guard.ts` hardening** (~150 LOC total, closes real prompt-injection/key-leak/host-guard edge cases immediately).
2. **`remote-feeds.ts` word-boundary + currency fix + `title-filter-conflicts.ts`** (eliminates silent substring false positives and bad USD assumptions).
3. **Two-rung ATS liveness for Greenhouse/Lever/Ashby/RemoteOK** in `job-manager.ts` (stops showing closed ATS roles as active).
4. **3-constraint repost pill + `listing_key` + 64-bit SimHash** (instant ghost-job & duplicate protection).
5. **Bullet-drift (`bullet-drift.ts`) + metric verification (`metrics.ts`)** added to `resume-tailor-guardrails.ts` (biggest leap in resume trustworthiness).

### 4-Phase Delivery Plan

| Phase | Focus | Key Items | Schema Changes (`MOVE_TABLES` + `CHANGE_TABLES` + PGlite) |
| :--- | :--- | :--- | :--- |
| **Phase 1: Trust & Security Foundation** *(1–2 wks)* | Stop silent lies, prompt injection & dead jobs | P0 #1 Fact Gate v2 · P0 #2 `posting-guard` + `clean-markers` + untrusted CI test · P0 #4 Two-rung liveness · P1 #6 quick fixes (`remote-feeds`, `redactKey`, `request-guard`, `safe-fetch` pin) | `jobs`: `integrity_status`, `integrity_classes`, `liveness_reason` |
| **Phase 2: Discovery & Posting Intelligence** *(2–3 wks)* | 10× board breadth & ghost-job radar | P1 #5 `listing_key`, SimHash & 3-constraint reposts · P1 #6 `scraperFetch()` + 8–10 new ATS/SEA/remote providers + board ownership verify + dead/empty board memory + confirm-at-employer · P3 #21 Company History 2-axis card | `jobs`: `listing_key`, `jd_simhash`, `first_seen_at`, `repost_count`; optional `scraper_board_health` |
| **Phase 3: Truthful Writing & Post-Apply Loop** *(2–3 wks)* | Prove scores work & kill post-apply friction | P0 #3 4-state provenance + 4-outcome UI · P1 #7 Paste reply/invite classifier · P1 #8 Smart follow-up cadence · P1 #9 Two-pass eval + neutral unknowns + Calibration/Velocity/Vendor Analytics · P1 #10 `cv-voice`, stylometry, A4/Letter, `MIN_PAGE_FILL`, `.overflow.pdf` | `answer_library`: provenance columns; optional `writing_profile` on `app_settings` |
| **Phase 4: Differentiators & Depth** *(3–4 wks)* | Comp, warm intros, SG pack & stateful interviews | P2 #11 Salary observations (`stated`), bonus-stripping parser, all-in comp · P2 #12 Contacts + LinkedIn `Connections.csv` join · P2 #13 Singapore Pack + compliance JSONs · P2 #14 Stateful Interview Suite + `.ics` + assessments · P2 #15 Golden evals + Diagnostics panel | New tables: `salary_observations`, `contacts`, `job_assessments` |

> **Migration reminder:** Whenever Phase 2–4 adds a table, register it in `MOVE_TABLES` (`web/src/lib/db/move/tables.ts`), add a `LOCAL_MIGRATIONS` `change_log` trigger + `CHANGE_TABLES` entry if live updates are needed, keep SQL PGlite-compatible (no `CREATE EXTENSION`), and update both `supabase_setup/init.sql` and `ALL_MIGRATIONS`.

---

## Appendix: Exact Reference File Map in `career-ops`

Use this table to jump straight to the best implementation references when building each Shortlisted module:

| Shortlisted Target | `career-ops` Reference File(s) to Study |
| :--- | :--- |
| `web/src/lib/cv-guard/` | `verify-cv-facts.mjs`, `verify-cv-structure.mjs`, `cv-title-check.mjs`, `cv-experience-order.mjs`, `lib/cv-payload-schema.mjs` |
| `web/src/lib/security/posting-guard.ts` | `posting-guard.mjs`, `docs/POSTING_GUARD.md`, `lib/untrusted-input.mjs`, `clean-markers.mjs`, `validate-untrusted-content-coverage.mjs` |
| `web/src/lib/security/` (privacy & egress) | `lib/privacy-guard.mjs`, `lib/llm-outbound.mjs`, `lib/egress-proxy.mjs`, `lib/redact-key.mjs`, `web/src/lib/origin-guard.mjs` |
| `web/src/lib/screening/` (provenance) | `story-provenance-check.mjs`, `lib/story-bank.mjs`, `modes/master-profile.md`, `lib/profile-cv-selection.mjs` |
| `web/src/lib/scraper/liveness/` | `liveness-api.mjs`, `liveness-core.mjs`, `check-liveness.mjs`, `confirm-at-employer.mjs`, `modes/_offer-verification.md` |
| `web/src/lib/scraper/http.ts` & boards | `providers/_http.mjs`, `_connection-scope.mjs`, `_host-pacing.mjs`, `_http-cache.mjs`, `_ip-guard.mjs`, `dead-boards.mjs`, `empty-boards.mjs`, `lib/board-truncation.mjs`, `verify-portals.mjs`, `discover-ats.mjs`, `employers/schema.json` |
| `web/src/lib/scraper/fingerprint.ts` & `reposts.ts` | `listing-fingerprint.mjs`, `fingerprint-core.mjs`, `detect-reposts.mjs`, `url-key.mjs`, `precheck-duplicate.mjs`, `lib/title-filter-conflicts.mjs` |
| `web/src/lib/scraper/salary.ts` & `web/src/lib/comp/` | `providers/_salary-text.mjs`, `lib/comp-fields.mjs`, `lib/pay-record.mjs`, `salary-gap.mjs`, `all-in-comp.mjs`, `negotiation-roi.mjs` |
| `web/src/lib/scoring.ts` & evals | `modes/_shared.md`, `modes/oferta.md`, `lib/score-action.mjs`, `lib/eval-evidence.mjs`, `prescore.mjs`, `jd-years.mjs`, `classify-tier.mjs`, `role-clarity.mjs`, `eval-golden.mjs`, `lib/golden-budget-analysis.mjs` |
| `web/src/lib/compliance/` & SG pack | `modes/sg/*.md`, `templates/*.yml`, `check-table-freshness.mjs`, `modes/oferta-signals/*.md` |
| `web/src/lib/cv-voice.ts` & `pdf.ts` | `cv-voice.mjs`, `writing-profile.mjs`, `voice-dna.template.md`, `ats-payload.mjs`, `verify-ats.mjs`, `templates/ats-rules.yml`, `templates/ats/cv-template.ats.html`, `generate-pdf.mjs`, `docs/CV_VISUAL_TESTING.md` |
| `web/src/lib/replies/` & `followups/` | `reply-matcher.mjs`, `lib/invite-evidence.mjs`, `invite-match.mjs`, `lib/reply-proposals.mjs`, `followup-cadence.mjs`, `followup-seed.mjs` |
| `web/src/lib/analytics/` | `calibrate.mjs`, `funnel-velocity.mjs`, `funnel-stages.mjs`, `analyze-patterns.mjs`, `company-history.mjs`, `interview-jd-terms.mjs`, `upskill.mjs` |
| `web/src/lib/contacts/` | `contacts.mjs`, `contact-lookup.mjs`, `contact-extract.mjs`, `linkedin-join.mjs`, `modes/contacto.md` |
| `web/src/lib/interview/` | `modes/interview/*.md`, `modes/interview-redflag.md`, `panelist-roles.mjs`, `templates/panelist-roles.yml`, `ics-interview.mjs`, `plan-ics.mjs`, `debrief-sync.mjs`, `assessment-log.mjs` |
| Diagnostics & Later P3 | `doctor.mjs`, `modes/offer-prep.md`, `linkedin-import.mjs`, `lib/linkedin-mail-drop.mjs`, `github-evidence.mjs`, `skill-proof-core.mjs`, `role-change-radar.mjs`, `application-answers.mjs`, `docs/INTAKE_AI_EXPORT.md`, `modes/pdf/hm-audit.md`, `learn.mjs` |
