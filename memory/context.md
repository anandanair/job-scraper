# JobTrack: System Architecture & Technical Context

> **Single Source of Truth for AI Coding Agents and Developers**  
> *Last Updated: December 2026*

---

## 1. System Overview

**JobTrack** is an autonomous job discovery, AI suitability evaluation, resume customization, and ATS typesetting platform. It consists of:
1. **TypeScript Scraping Engine (`web/src/lib/scraper/` & `web/scripts/scrape-jobs.ts`)**: Collects job listings from LinkedIn (via guest endpoints with `impit` native Chrome TLS/JA3/JA4 fingerprint impersonation), CareersFuture (typed REST API), Direct ATS job boards (Greenhouse, Lever, Ashby for target dream companies), and RemoteOK open feeds into Supabase PostgreSQL with local `node-html-markdown` conversion. Eliminates Python runtimes and pip dependencies completely.
2. **Fullstack Next.js Application (`web/`)**: Provides an interactive setup wizard, master resume studio, ATS visual theme designer, job dashboard, and REST API route handlers.
3. **TypeScript Batch Workers (`web/scripts/`)**: Autonomous worker processes for scraping, AI job scoring, custom resume generation, posting expiration checks, and master resume parsing.
4. **Supabase Backend**: Hosts application data (`jobs`, `base_resume`, `customized_resumes`, `resume_style_settings`, `app_settings`, `linkedin_geo_locations`). Storage buckets are deprecated in favor of on-demand in-memory PDF streaming.
5. **GitHub Actions CI/CD (`.github/workflows/`)**: Automates scheduled scraping, scoring, tailoring, and maintenance workflows on cron schedules.

---

## 2. Architectural Boundaries & Component Roles

```mermaid
graph TD
    subgraph ScraperEngine ["TypeScript Scraper Engine (web/src/lib/scraper/)"]
        S[scrape-jobs.ts] -->|HTML to Markdown via node-html-markdown| S_MD[Clean Markdown Job Postings]
        S -->|Dynamic Settings| DB[(Supabase PostgreSQL)]
    end

    subgraph FullstackWebApp ["Fullstack Next.js App (web/)"]
        UI[Next.js 16 App Router UI] -->|App Pages| Pages["/, /analytics, /setup, /settings, /resume-studio, /jobs, /whats-new"]
        API[API Route Handlers] -->|/api/*| DB
        LLM[Unified LLM Gateway<br/>web/src/lib/llm/gateway.ts] -->|Gemini / OpenAI / Anthropic / Fireworks / OpenAI-Compat| AI_OPS[Scoring & Tailoring]
        PDF[ATS Typesetting Engine<br/>web/src/lib/pdf.ts] -->|PDFKit 1:1 Engine| RES_PDF[ATS PDF Resumes]
    end

    subgraph BatchWorkers ["TypeScript Automation Workers (web/scripts/)"]
        W0[scrape-jobs.ts] -->|Collect Postings| DB
        W1[score-jobs.ts] -->|Evaluate Fit 0-100| DB
        W2[customize-resumes.ts] -->|Tailor & Snapshot Theme| DB
        W3[job-manager.ts] -->|Check Availability & Expire| DB
        W4[parse-resume.ts] -->|Parse PDF to JSON| DB
    end

    subgraph Automation ["GitHub Actions"]
        GH[Cron Workflows] --> BatchWorkers
    end
```

### Critical Boundaries
1. **No Python Web Server**:
   - There is **no** Flask, FastAPI, Django, or Python HTTP server in this project.
   - All REST API endpoints and server routes are Next.js Route Handlers located under [`web/src/app/api/`](web/src/app/api/).
2. **Scraping Engine 100% in TypeScript**:
   - Built in TypeScript under [`web/src/lib/scraper/`](web/src/lib/scraper/) and executed via [`web/scripts/scrape-jobs.ts`](web/scripts/scrape-jobs.ts) (`npm run scrape`). It uses `impit` (loaded lazily via [`web/src/lib/impit-client.ts`](web/src/lib/impit-client.ts) with automatic fallback to standard Node `fetch()` if native bindings are missing or blocked) for browser TLS (JA3/JA4) impersonation on LinkedIn, `cheerio` for fast HTML parsing, Direct ATS company board scraping (Greenhouse, Lever, Ashby), RemoteOK smart concept/synonym matching on tech-focused feeds (`?tag=engineer`, `?tag=dev`), and `node-html-markdown` for local Markdown conversion with zero LLM API cost. Direct ATS public APIs (Ashby, Greenhouse, Lever) and Schema.org `JobPosting` JSON-LD are also shared with the interactive Job Importer (`/api/jobs/import`) to reliably extract full descriptions from JavaScript-rendered SPAs.
   - **Smart Global Funnel (`linkedin.ts`, `careers-future.ts`, `title-relevance.ts`, `linkedin-triage.ts`)**: Replaces equal per-query quota slicing (`dailyCap / N`) with a global Phase 1 -> Hybrid Triage -> Phase 2 pipeline across both LinkedIn and CareersFuture. Collects adaptive Phase 1 cards across all queries in priority order (LinkedIn: `start=0`, paginating up to `start=50` when unseen yield is low, with 429-aware pacing), merges/deduplicates globally while tracking aligned multi-query hits, applies deterministic hard filters (`blacklisted_companies`, query-safe seniority guardrails including `Distinguished`/`Fellow`, dealbreaker stack in title) + chunked (<=18/call, `reasoningEffort: "low"`, `maxTokens: 16384`, structured `jsonSchema` IDs-only `{ keep: [...] }`, 60s timeout) LLM title-triage (`triageLinkedInCandidatesWithLLM` in `llm.ts` across all non-hard-rejected candidates, with deterministic fallback), enforces a Strict Quality Floor (`strict` >= 68, `balanced` >= 52, `broad` >= 35), and fetches Phase 2 details for qualifying winners up to `remainingQuota`.
   - Enforces a hard, non-overridable safety ceiling of 30 jobs/day per platform (`SAFE_MAX_SCRAPE_PER_SOURCE = 30`) across all active sources (LinkedIn, CareersFuture, RemoteOK, Direct ATS) to protect against guest endpoint rate-limits and IP blocking.
   - The project is fully unified in TypeScript with zero Python dependencies.
3. **TypeScript for Application Logic & Batch Workers**:
   - Job scoring, resume customization, PDF generation, job expiration, and resume parsing are written in TypeScript under [`web/scripts/`](web/scripts/) and [`web/src/lib/`](web/src/lib/).
   - `score-jobs.ts` prioritizes newest scraped listings first (`order("scraped_at", { ascending: false })`) to eliminate queue starvation and ensure fresh postings are evaluated immediately.
   - Failed scoring attempts are tracked in `jobs.score_attempts` / `jobs.last_score_error` (migration `20261212_02_job_score_attempts`): the queue orders by `is_interested`, then `score_attempts` ascending, then newest; jobs with >= 5 failures leave the automatic queue (manual rescore still works), and a run stops after 3 consecutive failures (provider outage / bad key).
4. **Single Source of Truth for Configuration (`app_settings`)**:
   - All user preferences (search queries, locations, LinkedIn filters, scraping sources) and AI settings (provider, model, API keys, RPM limits, budget) are stored in the Supabase **`app_settings`** table.
   - The TypeScript scraper dynamically fetches these settings at startup via `loadScraperSettings(supabase)`.
   - The LLM caller in `web/src/lib/llm.ts` reads `app_settings` as the exclusive source of truth for AI configuration and credentials.

---

## 3. Directory Layout

```
.
├── .github/workflows/          # Automated GitHub Actions
│   ├── scrape_jobs.yml         # Daily TypeScript job scraper (hourly gatekeeper with automatic missed-window catch-up evaluating user local timezone across active sources: LinkedIn, CareersFuture, RemoteOK, Direct ATS)
│   ├── score_jobs.yml          # TypeScript AI job scorer (every 4 hrs)
│   ├── hourly_resume_customization.yml # TypeScript resume tailor (every 4 hrs)
│   ├── job_manager.yml         # TypeScript job status manager (daily)
│   ├── release-please.yml      # On push to main: maintains the release PR; merging it tags vX.Y.Z, publishes the GitHub Release, swaps in user-facing notes, and calls release-assets.yml
│   ├── release.yml             # Manual fallback: publishes a GitHub Release on hand-pushed v* tags and calls release-assets.yml
│   ├── release-assets.yml      # Builds & uploads Phase 1 Portable ZIPs + Phase 2 Electron (.exe/.dmg) installers for Windows x64 and macOS arm64/x64
│   └── sync_upstream.yml       # Daily automatic fork sync from upstream repository
├── desktop/                    # Phase 2 Electron Desktop Shell (.exe / .dmg, Tray, Launch at Login, electron-updater)
│   ├── src/                    # main.ts, preload.ts, tray.ts, scheduler.ts, updater.ts
│   ├── electron-builder.yml    # NSIS + macOS DMG/ZIP packaging config
│   └── package.json
├── scripts/                    # Zero-dependency cross-platform launcher, packagers & self-updater helpers
│   ├── launch-helper.mjs       # Port 3000 reuse, lock-hash / production build guard (npm stdout routed to stderr), and /api/system/health browser opener
│   ├── portable-launcher.mjs   # Phase 1 zero-Node portable launcher (port 3000-3099 fallback + health check + browser open)
│   ├── build-workers.mjs       # Bundles web/scripts/*.ts into web/dist-workers/*.cjs via esbuild
│   ├── build-portable.mjs      # Assembles JobTrack-portable-<os>-<arch>(.zip) with bundled Node runtime
│   ├── build-desktop-main.mjs  # Compiles desktop/src/{main,preload}.ts via esbuild
│   ├── build-desktop-resources.mjs # Stages standalone app + compiled workers into desktop/resources/app
│   ├── lib/stage-standalone.mjs# Shared standalone + worker + PDFKit/Next runtime asset stager
│   └── updater.mjs             # Detached self-updater (Git + ZIP archive + --portable binary swap, rollback, live progress server). npm runs with `cwd: web/` (never `--prefix <path>`: Windows shell splits paths with spaces) and `npm install --include=dev` without inherited NODE_ENV=production
├── memory/                     # AI & Engineering Knowledge Base
│   ├── context.md              # Living technical architecture and conventions (this file)
│   ├── progress_latest.md      # Active monthly changelog and task tracker
│   └── archive/                # Monthly archived progress logs
├── supabase_setup/             # Database SQL Schemas & Migrations
│   ├── init.sql                # Complete initial schema, RPCs, storage buckets
│   ├── add_app_settings.sql    # App settings schema reference
│   └── resume_style_settings.sql # Resume style schema reference
├── web/                        # Next.js 16 Fullstack App & Automation Workers
│   ├── scripts/                # TypeScript batch worker scripts (run via tsx)
│   │   ├── check-schedule.ts   # Schedule gatekeeper for hourly local timezone workflow runs
│   │   ├── customize-resumes.ts# Resume customization batch worker
│   │   ├── get-scrape-matrix.ts# Resolves active scrape sources into include_* flags (GITHUB_OUTPUT) for scrape_jobs.yml matrix jobs
│   │   ├── job-manager.ts      # Job expiration & active status checker
│   │   ├── migrate.ts          # Automated database schema migration runner
│   │   ├── parse-resume.ts     # Resume PDF parser
│   │   ├── run-scheduled-pipeline.ts # Unified local OS scheduled pipeline (migrate -> schedule check -> scrape -> score -> tailor -> manage)
│   │   ├── score-jobs.ts       # Job scoring batch worker
│   │   └── scrape-jobs.ts      # TypeScript scraping engine worker
│   ├── src/
│   │   ├── app/                # App Router (Pages & REST API route handlers)
│   │   │   ├── api/            # Server-side API endpoints
│   │   │   │   ├── base-resume/       # Base resume CRUD
│   │   │   │   ├── companies/         # Deep company intelligence endpoint (/api/companies/[company]/intel)
│   │   │   │   ├── customized_resumes/# Tailored resume endpoints
│   │   │   │   ├── home/              # Daily Apply habit & screening vault (/api/home/habit: GET read-only snapshot for the navbar, POST mutations)
│   │   │   │   ├── jobs/              # Job actions, rescore, customize, import, outreach, interview-prep, cover-letter, screening-answer
│   │   │   │   ├── resume-style/      # ATS style configuration
│   │   │   │   ├── settings/          # App settings & LLM test
│   │   │   │   ├── setup/             # Setup wizard endpoints
│   │   │   │   └── system/            # Health, app-update, fork-sync, local-schedule, schema-status, automation-runs & local workflow triggers
│   │   │   ├── jobs/           # Jobs page lists (tailored, top-matches, new; /jobs redirects to the first non-empty), applied, [id]; [id]/cover-letter redirects to [id]?coverLetter=1
│   │   │   ├── resume-studio/  # Master Dual-Mode Resume Studio
│   │   │   ├── resume-style/   # ATS visual theme designer
│   │   │   ├── settings/       # AI provider, job preferences, schedule & automation configuration
│   │   │   └── setup/          # 4-step onboarding wizard (Database · AI · Resume · What to look for) + live first-run screen; GitHub Actions via dialog
│   │   ├── components/         # React components organized by feature
│   │   │   ├── ui/             # shadcn/ui primitives (sonner.tsx = app-wide <Toaster />); config in web/components.json
│   │   │   ├── analytics/      # Analytics page (AnalyticsHeader, StreakCard, WeekCard, TotalsCard, ActivityHeatmap, OutcomesCard, BestMatchesCard, JobPipelineCard)
│   │   │   ├── home/           # Daily Apply Sprint & Quick Triage experience (DailyApplyHub, MomentumBar, ApplySprintCard, ApplyKitPanel, QuickTriageDeck, DailyGoalCompleteCard)
│   │   ├── lib/                # Core business logic (llm.ts, pdf.ts, resumeParser.ts, etc.)
│   │   ├── utils/supabase/     # Supabase client/server initializers
│   │   └── types.ts            # Shared TypeScript interfaces & types
│   ├── package.json            # Web application dependencies & worker scripts
│   └── tsconfig.json
├── install.bat                 # 1-Click installer for Windows (normalizes fresh installs to %USERPROFILE%\JobTrack)
├── install.ps1                 # 1-Line PowerShell installer for Windows
├── install.sh                  # 1-Click / 1-Line installer for macOS/Linux (creates Desktop/App shortcuts)
├── start.bat                   # Fast production launcher with port-3000 reuse & health polling (Windows)
├── start.sh                    # Fast production launcher with port-3000 reuse & health polling (macOS/Linux)
├── update.bat                  # CLI wrapper for unified self-updater (Windows)
├── update.sh                   # CLI wrapper for unified self-updater (macOS/Linux)
├── package.json                # Root monorepo scripts
├── vercel.json                 # Vercel deployment configuration
├── AGENTS.md                   # AI Agent operational protocol
├── CLAUDE.md                   # Claude Code lightweight pointer
└── README.md                   # Complete human-facing documentation
```

---

## 4. Database Schema (Supabase)

### Tables
1. **`jobs`**:
   - Scraped listings with `job_id`, `company`, `job_title`, `level`, `location`, `description` (Markdown), `status` (`new` for unapplied opportunities regardless of scoring or tailoring state; `applied`, `interviewing`, `offer`, `rejected` for tracked applications), `is_active`, `resume_score` (ATS fit 0-100), `dream_score` (user dream alignment 0-100), `total_score` (composite 50/50 match 0-100), `score_breakdown` (JSONB rubric evaluation), `provider` (`linkedin`, `careers_future`, `greenhouse`, `lever`, `ashby`, `remote_ok`, `imported`), `salary_min`, `salary_max`, `salary_currency`, `salary_period`, `workplace_type` (`remote`, `hybrid`, `on-site`), `application_url`, `is_interested`, `customized_resume_id` (indicates customized resume readiness), `scored_at` (timestamptz, set by the scoring worker; counts toward the daily scoring limit, migration `20261218_02_jobs_scored_at`), `snoozed_until` (timestamptz, hides snoozed cards from Home Sprint/Triage), `last_surfaced_at` (timestamptz, dynamic feed rotation), `scraped_at`, `last_checked`. Unapplied listings are queried via resilient status filter `ACTIVE_UNAPPLIED_STATUSES = ['new', 'tailored', 'resume_generated']` in `queries.ts`. Migration `20261114_01_heal_tailored_jobs_status` healed all legacy `'tailored'` job statuses back to `'new'`.
2. **`base_resume`**:
   - Master Career Data Vault profile parsed from user's master PDF or edited in Resume Studio. Can store comprehensive history (5-10+ pages) with deep project and experience data. Fields: `id`, `name`, `email`, `phone`, `location`, `professional_title`, `header_note`, `hide_phone`, `hide_location`, `summary`, `skills` (text array), `education`, `experience` (including `job_title`, `company`, `location`, dates, `technologies`, `bullets`, `description`, `context_notes`, `hidden`, `pinned`), `projects` (including `name`, `role`, `url`, `date`, `technologies`, `bullets`, `description`, `context_notes`, `hidden`, `pinned`), `certifications` (including `hidden`, `pinned`), `languages`, `links` (JSONB supporting customizable `ResumeLinkItem[]` `{id, label, url}` and legacy `{linkedin, github, portfolio}` via `normalizeLinksList`), `custom_sections` (array of `{id, title, layout: 'entries'|'tags'|'text', always_include, entries|items|content}`, with in-place non-destructive layout conversion and `hidden` per entry), `section_order` (string array), `hidden_sections` (removed optional section keys), `section_titles` (custom heading overrides), `tailoring_preferences` (`target_length`, `focus_tone`, `custom_guidance`), `parsed_at`. Note: `context_notes` are internal AI-only background notes fed to tailoring and interview prep, and are strictly excluded from generated PDFs. Core sections (`personal`, `experience`, `education`, `skills`) are non-removable; optional sections (`links`, `summary`, `projects`, `certifications`, `languages`) can be removed (preserving saved data) and restored via `+ Add Section`.
3. **`customized_resumes`**:
   - Job-tailored resume variants. Links to `jobs.job_id` and contains tailored summary, tailored experiences, matched skills, snapshotted `custom_sections`, `section_order`, `hidden_sections`, `section_titles` (migration `20261206_01_custom_resume_sections`), `professional_title`, `header_note`, `hide_phone`, `hide_location`, `curation_plan`, `tailoring_preferences` (migration `20261206_02_tailoring_freedom_and_metadata`), generated timestamp, and `theme_config` (JSONB snapshot of active styling at application time).
4. **`resume_style_settings`**:
   - Pure visual ATS theme configurations (personas). Stores font family (`Helvetica`, `Times-Roman`, `Courier`), font scale (`compact`, `normal`, `spacious`), line spacing (`tight`, `normal`, `relaxed`), header layout, margins, heading style, skills layout, and accent colors. Section ordering, visibility, and custom headings live strictly on Resume Content (`base_resume` / `customized_resumes`) so switching personas never overwrites section structure.
5. **`app_settings`**:
   - Single-row table storing global application preferences:
     - AI provider (`gemini`, `openai`, `anthropic`, `fireworks`, `openai_compatible`), model name, API key, optional `llm_base_url` (migration `20261202_01_llm_gateway_base_url`), RPM rate limits, daily budget.
     - Search preferences: LinkedIn queries (ordered by user priority), GeoID, job type, date posted, `linkedin_relevance_strictness` (`strict` | `balanced` | `broad`, migration `20261130_01_linkedin_smart_funnel_settings`), `linkedin_sort_by` (`relevance` | `recent`), CareersFuture queries, categories, active platforms (`linkedin`, `careers_future`, `ats`, `remote_ok`). Direct ATS target companies are configured under Job Search Settings.
      - Search strategy mode (migration `20261110_02_job_search_mode_and_strategy`): `job_search_mode` (text, default 'get_hired_fast'). Supports 'get_hired_fast' (pure ATS qualification, dream checklist dormant, zero gating penalty) and 'dream_hunter' (dual ATS + dream checklist evaluation, strict gating).
     - Multi-country preferences (migration `20261109_01_dream_job_enhancements`): `search_locations` (JSONB array of `{label, country, query, active}`).
     - Dream Job Checklist (migration `20261109_01_dream_job_enhancements`): `dream_job_profile` (JSONB: min salary, preferred work modes, must-have skills, dealbreakers, culture priorities; desired titles removed in favor of stack/seniority; target_ats_companies decoupled from scoring and managed under Job Search Settings).
     - Daily AI limits (`web/src/lib/daily-limits.ts`): `max_jobs_per_search.daily_jobs` / `daily_resumes` (default 20 / 4) are daily totals wherever JobTrack runs. `score-jobs.ts` counts `jobs.scored_at` and `customize-resumes.ts` counts `customized_resumes.created_at` since local midnight in `schedule_timezone`, and each run only does what's left (`--limit` / `--force` bypass). `jobs_to_score_per_run` / `jobs_to_customize_per_run` are still written as daily ÷ 6 (`legacyPerRunBatch`) only for GitHub forks that haven't synced; current workers ignore them. The usage estimator (`calculateMonthlyCost`) counts tailoring as `TAILORING_CALLS_PER_RESUME` = 3.3 calls and flags `isBufferLow` when less than `MANUAL_HEADROOM_SHARE` (20%) of a free daily cap is left.
     - Scheduling & Automation (migrations `20261102_01_schedule_timezone_and_timing`, `20261206_03_automation_mode_and_fork_metadata`): `schedule_timezone` (text, default `'Asia/Singapore'`), `schedule_hour` (int, default `19`), `schedule_minute` (int, default `0`), `last_scraped_at` (timestamptz), `automation_mode` (`'local'` | `'github'` | `'manual'`, nullable for legacy installs), `github_repo_owner` (text), `github_repo_name` (text). Gatekeeper (`web/src/lib/schedule-utils.ts`) features automatic catch-up execution if scheduled runners are delayed or dropped past the target window, initial run immediate dispatch, and 4-hour spacing safeguards. A window counts as done only when `last_scraped_at >= most recent target` (no calendar-day rule, which used to drift the schedule to just after midnight after a manual run); "yesterday" uses calendar arithmetic for DST safety. Dashboard Hero surfaces an amber stale scrape banner with 1-click execution when last scrape is >= 24h old.
     - Onboarding status: `setup_step`, `setup_completed`.
     - Daily Apply Habit & Screening Vault (migration `20261217_01_daily_apply_sprint_and_habits`): `daily_apply_goal` (int 1–20, default `3`), `habit_state` (JSONB managed by `web/src/lib/gamification/`: `current_streak`, `longest_streak`, `last_completed_date`, `lives` default `1` / max `2`, `life_earned_date`, `frozen_dates`, `triage_date`, `triage_count_today`, `locked_date`, `locked_count_today`, `lock_prompt_dismissed_date`, `goal_completed_date`, `xp`, `total_applies`, `total_reviews`, `badges`), `screening_vault` (JSONB: work auth, sponsorship, notice period, salary expectation, relocation, years of experience, `custom_snippets`).
6. **`linkedin_geo_locations`**:
   - Pre-populated mapping of global locations to LinkedIn `geoId`s (e.g., Singapore `102454443`, United States `103644278`, Dubai / United Arab Emirates `100205264`).
   - `resolveGeoLocation(location, geoId)` in `web/src/lib/setup/geoLocations.ts` provides multi-alias resolution (e.g. "Dubai / UAE", "UAE", "UK", "US"), commits typed queries on Enter/blur in `LocationCombobox`, auto-heals stale Singapore GeoID fallbacks (`102454443`) for non-Singapore locations, and automatically excludes Singapore-only `careers_future` from scraping sources.
7. **`jobs` application-tracking columns** (migration `20261101_01_applied_jobs_tracking`):
   - `follow_up_at` (timestamptz): user-set follow-up reminder; surfaced as due/overdue badges on the Applied page.
   - `next_event_at` (timestamptz) + `next_event_label` (text): next scheduled event (e.g., interview round) with countdown banner.
   - `status_history` (jsonb, default `[]`): append-only array of `{from, to, at, note}` transitions, auto-appended by the `PATCH /api/jobs/[job_id]` route (transient `note` body field) and rendered as a timeline.
   - Applied-page statuses are `applied`, `interviewing`, `offer`, `rejected` (the RPC `get_applied_jobs_sorted` includes `rejected` in its default set and supports `p_sort_by = 'follow_up_at'`).

8. **`automation_runs`** (migrations `20261103_01_automation_runs_telemetry`, `20261206_04_realtime_automation_runs`):
   - Telemetry execution records for GitHub Action and local workflows (`scrape_jobs`, `score_jobs`, `customize_resumes`, `job_manager`).
   - Retention: Auto-prunes to latest 100 actual worker runs. Skipped hourly schedule checks are excluded from logging to preserve telemetry capacity.
   - Published to `supabase_realtime` with `REPLICA IDENTITY FULL` and read-only (`FOR SELECT TO anon, authenticated USING (true)`) RLS policy; `withTelemetry` flushes every `2s` during runs.

9. **`cover_letters`** (migration `20261103_02_cover_letters`):
   - On-demand custom tailored cover letters. Links 1:1 to `jobs.job_id` with cascade delete.
   - Fields: `id` (uuid), `job_id` (text unique fk), `content` (text), `tone` (text, e.g. `confident_professional`, `executive`, `technical`, `short_note`), `created_at`, `updated_at`.

9a. **`job_screening_questions`** & **`answer_library`** (migration `20261218_01_screening_questions_and_answer_library`, server-only):
   - `job_screening_questions`: Apply Kit question cards per job (`id`, `job_id` fk cascade, `position`, `question`, `notes` = the user's "Your take", `answer`, `max_length`, `library_id` fk → answer_library on delete set null, timestamps). API: `GET/POST /api/jobs/[job_id]/questions`, `PATCH/DELETE /api/jobs/[job_id]/questions/[question_id]`.
   - `answer_library`: reusable saved Q&As (`id`, `question`, `notes`, `answer`, `source_job_id`, `source_company`, timestamps). API: `GET/POST /api/answer-library` (POST with `question_id` links the card), `PATCH/DELETE /api/answer-library/[id]`. The migration moved old `screening_vault.custom_snippets` into it; the vault now holds only the six fixed facts.
   - Data access in `web/src/lib/screening/store.ts`; keyword matching (stopwords, synonyms, company names ignored, cosine over token sets, min 0.34, top 3) in `web/src/lib/screening/match.ts`.

10. **`job_interview_prep`** (migration `20261109_01_dream_job_enhancements`):
   - On-demand AI interview preparation guides. Links 1:1 to `jobs.job_id` with cascade delete.
   - Fields: `id` (uuid), `job_id` (text unique fk), `guide` (JSONB: company_overview, 30_second_pitch, technical_questions with key focus, behavioral_star_answers with STAR breakdown, smart_questions_to_ask), `created_at`, `updated_at`.

11. **`company_profiles`** (migrations `20261110_03_company_profiles_and_grounded_scoring`, `20261127_01_company_intel_v2_pulse_and_dossier`):
   - Two-stage public company intelligence cache: Stage 1 (30d Glassdoor/firmographics + 7d 30-day news & HN pulse) and Stage 2 (7d deep dossier: validated Reddit threads, HN comments, GitHub org activity, ATS hiring snapshot, and synthesized AI dossier).
   - Fields: `company_name` (text PK, normalized lowercase), `domain` (text), `ticker` (text), `industry` (text), `size_band` (text), `headquarters` (text), `glassdoor_rating` (numeric 3,1), `glassdoor_reviews_count` (int), `culture_summary` (text), `source_snippets` (JSONB array of `{title, snippet, link}`), `pulse_data` (JSONB), `hiring_snapshot` (JSONB), `dossier` (JSONB), `pulse_updated_at` (timestamptz), `deep_updated_at` (timestamptz), `created_at`, `updated_at`.

12. **Supabase Realtime Publication** (migrations `20261110_04_realtime_jobs_publication`, `20261206_04_realtime_automation_runs`):
   - `jobs` table added to `supabase_realtime` publication with `REPLICA IDENTITY FULL` and a read-only `"Allow public read access on jobs"` RLS policy (`FOR SELECT TO anon, authenticated`).
   - **Browser (anon) access lockdown** (migration `20261212_01_lockdown_anon_access`, mirrored at the end of `init.sql`): anon/authenticated have no write privileges on any table and may only `SELECT` `jobs` and `automation_runs` (Realtime). Every other table is server-only (service role). Default privileges no longer grant future tables/functions to anon/authenticated. New tables must not add anon policies unless the browser genuinely needs Realtime on them.
   - Powers zero-latency WebSocket update notifications (`useRealtimeJobs`, `RealtimeJobsProvider`, `RealtimeUpdateToast` — one persistent Sonner toast with a Refresh action) across all pages for background scrapes, cloud workflows, and local CLI runs. Local mutations are transiently ignored via `markJobMutated` to prevent self-notification loops.
   - `automation_runs` table added to `supabase_realtime` publication with `REPLICA IDENTITY FULL` and read-only (`SELECT`) RLS policy, powering live zero-polling updates in `ExecutionLogsTab` (with Live/Paused status pill) and `ExecutionLogModal` (combined with `/api/system/trigger-workflow?stream=true` SSE for instant local stdout streaming).

### Storage Architecture (On-Demand Streaming)
- **Supabase Storage Buckets (`resumes`, `personalized_resumes`)**: Fully deprecated.
- **On-Demand PDF Generation**: PDFs are compiled in-memory on demand via PDFKit (`/api/customized_resumes/[id]/pdf`, `/api/jobs/[job_id]/cover-letter/pdf`, and `/api/generate-resume`) in ~25ms. This ensures a single source of truth in PostgreSQL, zero storage costs/quota usage, no expiring signed URLs, and instant ATS rendering.

---

## 5. Technology Stack & Key Libraries

| Area | Technologies |
| :--- | :--- |
| **Frontend UI** | Next.js 16 (App Router), React 19, Tailwind CSS v4, Lucide React, shadcn/ui (`web/components.json`), Sonner (toasts), next-themes (light / dark / system) |
| **PDF Generation** | PDFKit (server-side 1:1 typesetting), React-PDF (client preview) |
| **Database & Auth** | Supabase (PostgreSQL, Row Level Security, Storage Buckets, `@supabase/ssr`) |
| **Job Scraper** | TypeScript, `impit` (Rust TLS/JA4 impersonation), `cheerio`, `node-html-markdown` |
| **AI LLM Gateway** | Unified official-SDK gateway (`@google/genai`, `@anthropic-ai/sdk`, `openai`) supporting Google Gemini, OpenAI, Anthropic, Fireworks AI, and OpenAI-Compatible endpoints |
| **Security & Secrets** | Tweetsodium (libsodium sealed-box encryption for GitHub Actions secrets) |
| **CLI Execution** | `tsx` for TypeScript worker execution without separate build steps |

---

## 6. Unified LLM Gateway (`web/src/lib/llm/gateway.ts` & `web/src/lib/llm.ts`)

- Single gateway entrypoint (`callLLM` / `callLLMWithResult`) routing strictly by explicit `llm_provider` from `app_settings` (with `validateLLMSettings` rejecting unsupported/legacy providers cleanly and zero cross-provider or cross-model silent fallback).
- Unified `CallLLMOptions` across all 5 providers: `prompt`, `systemPrompt`, `temperature`, `topP`, `maxTokens` (auto-clamped to model `capabilities.maxOutputTokens`), `stopSequences`, `jsonMode`, `jsonSchema`, `thinkingMode` (`off` | `auto` | `enabled`), `reasoningEffort` (`none` | `minimal` | `low` | `medium` | `high` | `xhigh` | `max` — auto-snapped to each model's supported efforts), and `thinkingBudget`, returning normalized `LLMResult` (`text`, `usage`, `finishReason`).
- Official SDK adapters (`web/src/lib/llm/adapters.ts`) backed by typed `ModelCapabilities` in `web/src/lib/setup/modelCatalog.ts`:
  - **Google Gemini (`@google/genai`)**: `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon` (native `systemInstruction`, `thinkingConfig`, and `responseMimeType` / `responseJsonSchema`).
  - **OpenAI (`openai` Responses API)**: `gpt-6-luna`, `gpt-6.1-terra`, `gpt-6.2-sol`, `gpt-6.3-astra` (`client.responses.create` with `reasoning.effort` and `text.format`).
  - **Anthropic (`@anthropic-ai/sdk`)**: `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-fable-5-2` (adaptive `thinking` — Opus/Sonnet 5.5 and Fable 5.2 reject disabled thinking, so `canDisableThinking: false` maps thinking-off to effort `low`; `output_config.effort`, and `output_config.format` JSON schema enforcement).
  - **Fireworks AI (`openai` Chat Completions)**: `deepseek-v4p1-flash-1214` (default; the older `deepseek-v4p1-flash` / `-1017` are retired and auto-routed to it via `RETIRED_MODEL_ALIASES` in `modelCatalog.ts`, applied in `validateLLMSettings`), `glm-5p3-flash`, `glm-5p3`, `qwen3p8-max`, `kimi-k3p1-pro` (`baseURL: "https://api.fireworks.ai/inference/v1"` with `reasoning_effort` and inline `<think>` stripping).
  - **OpenAI-Compatible (`openai` Chat Completions)**: Custom `llm_base_url` (OpenRouter, DeepSeek, Together AI, Ollama/localhost with optional API key, and automatic 400/422 fallback for optional params).
- Provider-first model selection UI shared between Setup (`Step2AiEngine.tsx`) and Settings (`AiEngineSettings.tsx`) via `ProviderModelSelector.tsx` and `modelCatalog.ts`.
- Respects `llm_max_rpm` and `llm_request_delay_seconds` to prevent quota exhaustion.
- Exponential backoff with jitter only on transient `429` / `5xx` / timeout errors (failing fast on `400`/`401`/`403`/`404`).
- **Multi-Stage Resume Tailoring Pipeline (Grounded 3-Stage Flow + Conditional Repair)**:
  - **Exclusion of 'Not Interested' Postings**: Postings marked as Not Interested (`is_interested = false`) are strictly excluded from automated batch tailoring (`customize-resumes.ts`) and API routes, regardless of fit score (even 100/100). Candidate selection prioritizes explicitly marked interested jobs (`is_interested = true`) before unreviewed jobs (`is_interested = null`) via `.or("is_interested.is.null,is_interested.eq.true")` and `.order("is_interested", { ascending: false, nullsFirst: false })`.
  - **Stage 1 (The Strategist)**: `curateResumeStrategy` (`reasoningEffort: "medium"`, 90s timeout) analyzes target role pain points, anchors `verified_primary_identity` strictly to held roles/tenure, classifies `role_fit_type` (`direct_match` | `adjacent_pivot`), separates career tenure from project/recent stack provenance (`tenure_vs_stack_boundary`), extracts `verified_bridge_keywords`, curates 8-15 matching skills, selects 1-3 best projects, defines `missing_skills_acknowledged`, and creates role-by-role guidance without referencing hiring company names or third-person narration.
  - **Stage 2 (The Decoupled Copywriter)**: `writeTailoredResumeContent` (`reasoningEffort: "low"`, 75s timeout) is decoupled from raw JD prose—writing strictly from `baseResume` + `CurationPlan`—to craft truthful ATS copy using a "Truthful Bridge" summary (never adopting unheld target titles or attaching total career years to recent/project stacks) while preserving 100% of historical timeline (companies, titles, dates).
  - **Stage 2.5 (Deterministic Validation, Grounding Audit & Conditional Repair - `web/src/lib/resume-tailor-guardrails.ts`)**: `validateAndHealResume` verifies timeline integrity, caps projects at 3, and strips verified missing skills from `skills[]`. `auditTailoredResumeGrounding` deterministically checks for `unheld_target_title_claim`, `tenure_stack_fusion`, and `missing_skill_leak` (0 extra LLM calls on clean runs); on violations, triggers 1 fast targeted repair pass (`repairTailoredResumeContent`) with `applyDeterministicSafeFallback` if violations persist.
  - **Stage 3 (The Evaluator / Rescorer)**: `scoreJobWithResume` rescores job suitability against the tailored resume and marks `resume_score_stage = 'custom'`.
- **On-Demand Cover Letter Engine (`generateCoverLetterWithLLM`)**:
  - Generated exclusively on-demand (never during batch runs) using base resume and job description.
  - Features anti-hallucination enforcement, anti-cliché bans, user-chosen tones (`confident_professional`, `executive`, `technical`, `short_note`), and optional custom guidance context.
- **Dual-Mode AI Job Evaluation (`evaluateJobFit`)**:
  - **Deterministic score finalisation (`web/src/lib/scoring.ts` `finalizeJobScores`)**: the LLM's sub-scores are clamped to their rubric ranges, top-level `resume_score`/`dream_score` can never exceed their sub-score sums, and the downgrade (<=40), salary-floor (<=40, computed in code when currencies match) and low-rating (<3.0 -> <=50) caps are enforced in code, adding the matching red flag when the model omitted it. A real dream score of 0 stays 0. The JD is fenced as untrusted data in the prompt. `computeTotalScore` keeps `total_score` in sync whenever `resume_score` changes (both tailoring paths).
  - Respects user's active `app_settings.job_search_mode`:
    - **Get Hired Fast** (default): Focuses 100% on qualification and ATS fit (`resume_score`), completely omitting dream checklist from prompt to reduce token consumption and latency. `dream_score` is stored as `null`, and `total_score = resume_score`. Automated tailoring requires only `resume_score >= 60`.
    - **Dream Hunter**: Computes both `resume_score` (0-100 ATS fit) and `dream_score` (0-100 grounded alignment). `total_score = round(resume_score*0.5 + dream_score*0.5)`, Top Matches and automated tailoring strictly gate on `dream_score >= 60`.
      - **Semantic Seniority Downgrade Gating**: The LLM infers seniority tier from responsibilities, autonomy, and requirements across the entire JD. If the candidate targets Mid/Senior/Lead and the role is evaluated as Entry-level / Junior / Tier 1 Support / Intern, `dream_seniority_score` is set to 0, `dream_score` is hard-capped at $\le 40$, and a `"Career Downgrade"` flag is added to `red_flags`, strictly disqualifying it from Top Matches and custom resume tailoring while retaining it in the general feed.
      - **Salary Floor Enforcement**: Scraped compensation (`salary_min`, `salary_max`, `salary_currency`, `salary_period`) is forwarded to the LLM. Undisclosed salary is treated as Neutral (0 penalty), while disclosed pay with `salary_max < salary_floor_min` is capped at $\le 40$ with a `"Below Salary Floor"` red flag.
  - **Grounded Company Intelligence v2 Pipeline (`web/src/lib/company-intel.ts` & `web/src/lib/company-intel/*`)**:
    - **Stage 1 (Fast Scoring Intel — Dream Hunter mode only; `get_hired_fast` remains 100% ATS-only):** Combines job URL / Wikidata entity resolution (`domain`, `ticker`, `industry`, `headquarters`), resilient 3-rung keyless web search (`Brave HTML -> DuckDuckGo HTML -> Startpage HTML` with per-run `RungHealth` circuit breaking) for Glassdoor (30d TTL) + 30-day risk/news (7d TTL), and Hacker News Algolia search (7d TTL). Excludes Reddit from Stage 1 to prevent noise in batch scoring.
    - **Stage 2 (On-Demand Deep Dossier — `/api/companies/[company]/intel` & AI Copilots):** Triggered on-demand in `CompanyIntelModal.tsx` (available for both `get_hired_fast` and `dream_hunter` jobs) and consumed by `interview-prep`, `outreach`, and `cover-letter`. Adds strictly validated keyless Reddit search + comments (5-layer entity + employer-context + consumer-noise + engagement gate), HN Firebase comments, GitHub org activity, ATS hiring signals (`greenhouse`, `lever`, `ashby`, `workable`, `smartrecruiters`), and a 7-day cached AI dossier synthesis.
    - **Transparent 4-Part Rubric for Dream Score**:
      1. `dream_craft_score` (0-35 pts): Favorite tech stack matches vs dealbreakers avoided.
      2. `dream_workplace_score` (0-25 pts): Remote, Hybrid, or Onsite preference match.
      3. `dream_seniority_score` (0-20 pts): Seniority tier and career trajectory fit. Semantic downgrade docking (0 pts) + hard cap ($\le 40$) applied when role is below target level.
      4. `dream_culture_score` (0-20 pts): Grounded in public Glassdoor ratings and employee reviews. Unmentioned perks default to Neutral (14/20 pts) to eliminate arbitrary score capping. Low rating (<3.0) or severe toxicity caps `dream_score` at 50 max.
  - **Complete Transparency & Inspection UI (`CompanyIntelModal.tsx`)**:
    - Accessible via "Rescore with Intel" and "Company Intel & Reasoning" buttons on Job Details and Top Matches list.
    - Surfaces live vs cached status, Glassdoor star rating and review count, synthesized culture summary, clickable verifiable source URLs, sub-score bars, matched skills, missing skills, red flags, and career advice.
  - Produces structured `score_breakdown` containing sub-scores and `company_intel` transparency block.
- **On-Demand Recruiter Outreach Copilot (`generateOutreachNotesWithLLM`)**:
  - Generates 3 tailored networking assets on-demand: (1) LinkedIn Connection Note (<300 chars, concise, hook-driven), (2) InMail / Cold Email (structured pain-point pitch), and (3) Mutual Connection Referral Request.
  - User chooses tone (`direct_impactful`, `friendly_warm`, `executive`), recipient name, and custom context before triggering generation.
- **On-Demand AI Interview Prep Copilot (`generateInterviewPrepWithLLM`)**:
  - Compiles comprehensive, customized interview prep guides: company snapshot & culture notes, 30-second elevator pitch, targeted technical questions with key focus areas, behavioral questions with tailored STAR-framework answer scripts, and smart reverse questions to ask the interviewer.
  - Supports configurable interview tones (`balanced`, `technical`, `behavioral`, `executive`) and custom candidate notes selected before generation.
  - Persisted 1:1 in `job_interview_prep` table for instant recall; modal checks existing records via GET without consuming LLM quota.
- Single source of truth: Supabase `app_settings.llm_api_key` (environment variables strictly contain Supabase connection keys only).

---

## 7. ATS PDF Typesetting Engine (`web/src/lib/pdf.ts`)

- Generates 1:1 pixel-accurate ATS-compliant PDFs using **PDFKit**.
- **ATS Rules Enforced**:
  - Pure text layer readable by automated applicant tracking parsers.
  - Standard system fonts: `Helvetica`, `Times-Roman`, `Courier`.
  - Widow and orphan prevention: Heading kept with at least the first block of content across page boundaries.
  - Abbreviation preservation: Prevents incorrect sentence splitting for `e.g.`, `i.e.`, `Ph.D.`, `U.S.`.
  - Dynamic page budgeting: Configurable typography scales (`compact`, `normal`, `spacious`) and margins to fit 1-page or 2-page targets.

---

## 8. Development & Operational Commands

All commands are executed from the repository root:

```bash
# --- Web Application ---
npm run dev              # Start Next.js development server (http://localhost:3000)
npm run build            # Build Next.js application for production
npm run start            # Run production Next.js server
npm run install:web      # Install web dependencies (npm --prefix web install)

# --- Job Scraper ---
npm run scrape           # Run TypeScript scraper using settings from Supabase (impit + cheerio)
npm run scrape:force     # Run scraper bypassing daily scraped caps and calendar day limits
npm run test:scraper     # Run diagnostic and live parity tests on scraping engine
npm run typecheck        # tsc --noEmit
npm run lint             # ESLint CLI (web/eslint.config.mjs); pre-existing rule backlog is warn-level, new errors fail CI
npm test                 # Vitest unit tests (web/src/**/*.test.ts, config web/vitest.config.mts)
npm run scrape -- --force --source linkedin --query "Frontend Engineer" --limit 10

# --- TypeScript Automation Workers ---
npm run score            # Evaluate unscored jobs against master resume (0-100 score)
npm run score:force      # Evaluate jobs bypassing default batch limits
npm run customize        # Tailor custom resumes for top matches (score >= 60)
npm run manage           # Verify job availability & expire listings >30 days
npm run parse-resume     # Parse master resume.pdf into base_resume table

# --- On-Demand Local Automation Runner (Web UI) ---
# Accessible directly in Settings -> Schedule & Limits and Run History.
# Spawns isolated worker processes via POST /api/system/trigger-workflow with SSE stdout streaming (?stream=true) and Supabase Realtime telemetry.
```

---

## 9. Code Conventions & Rules for Changes

1. **Path Aliases**: In `web/`, use `@/*` to map to `web/src/*`. `tsx` only reads `tsconfig.json` from the current working directory, so every worker/CI step must run with cwd = `web/` (i.e. `npm run <script>` from the root, which uses `npm --prefix web run`). Never run `npx tsx -e ...` or `tsx web/scripts/...` from the repo root: any runtime `@/…` import then fails with `Cannot find module '@/…'`. Put CI logic in `web/scripts/` (e.g. `get-scrape-matrix.ts`) instead of inline workflow scripts.
2. **Components**:
   - Place components in `web/src/components/<feature>/`.
   - Client components must include `'use client';` at the top.
   - **User feedback**: all short-lived messages (success/error/info/warning, Undo, progress) use `toast` from `sonner` via the single `<Toaster />` in `app/layout.tsx` (`components/ui/sonner.tsx`: follows the active theme, bottom-right, rich colors, close button, 5s default). Undo = `action: { label: "Undo", onClick }` + `duration: 8000`; progress = `toast.loading(msg, { id })` then `toast.success/error` with the same `id`. Inline messages only for field validation, content-replacing error screens, and lasting page state. No custom toast components or `useState` message banners (see AGENTS.md guardrail 8).
   - **Theming (color theme + light / dark / system)**: two independent per-browser choices. Mode: `next-themes` (`components/providers/ThemeProvider.tsx`: `attribute="class"`, `defaultTheme="system"`) toggles `.dark` on `<html>`. Color theme: `data-palette` on `<html>` (default `jade` "Fresh Start"; `lagoon` "Clear Skies", `berry` "Bold & Playful", `periwinkle` "Soft Periwinkle", `classic`), set before first paint by `PALETTE_INIT_SCRIPT` in `app/layout.tsx` and changed via `usePalette()` (`lib/theme/use-palette.ts`, localStorage key `jobtrack-palette`, synced across tabs). Palette values (neutrals, `primary*`, `inverse*`, `streak*`) live in `lib/theme/palettes.ts` and are generated into a marked block of `app/globals.css` by `npm run theme:css` (`palettes.test.ts` guards drift); shared status/tag hues (`success`/`warning`/`danger`/`info`/`purple`/`violet`/`blue`/`teal`/`orange`: `{hue}`, `-foreground`, `-soft`, `-soft-foreground`, `-border`), `hero-{primary,streak,emerald,rose,sky}-*` (color-mix tints of the palette) and `chart-1..5` (`chart-1` = primary) sit in the `:root, .light` / `.dark` blocks. A `.light`/`.dark` class forces a mode on a subtree and keeps the palette (resume paper = `.light`; log console/code blocks = `.dark`). UI: one-click sun/moon `components/ThemeToggle.tsx` (navbar, no menu) and Settings → Appearance (`components/settings/AppearanceSettings.tsx`: color theme cards + light/dark/system). Font: Figtree via `next/font` mapped to `font-sans`. `npm run lint` includes `lint:colors` (`web/scripts/check-theme-colors.ts`), which rejects raw palette classes (AGENTS.md guardrail 9).
   - **Dropdowns (`components/ui/app-select.tsx`)**: every dropdown is `AppSelect` (`value`, `onValueChange`, flat or grouped `options` with optional `description` line, `size` sm/default) over the restyled shadcn/Base UI `components/ui/select.tsx` (rounded-xl trigger with open ring and rotating chevron, popover list with highlighted rows and a primary check, popup layer `z-[70]` so it opens above dialogs). Native `<select>` is not used anywhere.
   - **Global Dialog System (`components/ui/app-dialog.tsx` & `components/ui/confirm-dialog.tsx`)**: all modals and confirmation dialogs across the app use `AppDialog` (with `AppDialogHeader`, `AppDialogSubHeader`, `AppDialogBody`, `AppDialogFooter`, `size` presets `sm`/`md`/`lg`/`xl`/`2xl`, semantic header `tone`, and `dismissible` async lock) or `ConfirmDialog` / `useConfirm()` (mounted once via `ConfirmDialogProvider` in `app/layout.tsx`), built on `shadcn/ui` (`base-nova` / `@base-ui/react`) with themed token surfaces, bottom-sheet mobile layout (`<sm`), centered desktop modal (`>=sm`), and `overscroll-contain` scroll handling. Never introduce hand-rolled `fixed inset-0` modals or native browser `confirm()`/`alert()` dialogs.
3. **Route Handlers**:
   - Endpoints belong in `web/src/app/api/<route>/route.ts`.
   - **Request guard (`web/src/proxy.ts` + `web/src/lib/security/request-guard.ts`)**: the API has no user auth and runs with the service-role key, so the server binds to `127.0.0.1` (`next start/dev -H 127.0.0.1`), every route rejects non-loopback `Host` headers (DNS-rebinding defence; extra hosts via `JOBTRACK_ALLOWED_HOSTS`, skipped on Vercel), and `/api/*` rejects `Sec-Fetch-Site: cross-site` and mismatched `Origin` (CSRF defence). Scripts/curl without Origin are allowed.
   - **Secrets never reach the browser**: responses and client props pass settings through `redactAppSettings()` (`web/src/lib/security/settings-secrets.ts`), which blanks `llm_api_key` and adds `llm_api_key_set` / `llm_api_key_hint`. A blank submitted key keeps the saved key only for the same provider (and base URL for `openai_compatible`) via `resolveStoredApiKey` / `isSameLLMTarget`; changing provider/endpoint without a new key clears it. `/api/setup/status` returns the service-role key only while setup is incomplete.
   - **Outbound fetches of user/scraped URLs** must use `safeFetch` + `readTextCapped` (`web/src/lib/net/safe-fetch.ts`): http(s) only, private/loopback/link-local addresses blocked on every redirect hop, body size capped.
   - Return standard `NextResponse.json(...)`.
   - Use `createSupabaseServerClient()` or `createSupabaseStaticClient()` from `@/utils/supabase/server`.
4. **Environment Variables**:
   - `web/.env.local` (or root `.env`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. When running packaged (`JOBTRACK_PACKAGED=portable|electron` via `web/src/lib/paths.ts`), credentials & `.jobtrack/` logs live in OS App Data (`%APPDATA%\JobTrack` / `~/Library/Application Support/JobTrack`, overrideable via `JOBTRACK_DATA_DIR`), with automatic one-time migration from legacy `~/JobTrack/web/.env.local`.
   - Read env files only through `web/src/lib/env.ts` (`parseEnv`, `readEnvFiles`, `readEnvKeyFromDisk`, `getSupabaseEnvCredentials`); write them only through `writeEnvFiles` (`web/src/lib/setup/envWriter.ts`), which validates values, merges with existing files (user variables kept) and writes atomically. Worker scripts load env via `web/scripts/load-env.ts`.
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` must be the anon/publishable key, never the service-role key (it is injected for the browser). `RootLayout` injects `window.__JOBTRACK_RUNTIME__` (and `/api/system/runtime-config`) so prebuilt CI binaries support Realtime without build-time env vars (`utils/supabase/client.ts` reads runtime config first). `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY` is not supported. `instrumentation.ts` logs a security error if anon == service key.
5. **Home Daily Apply Hub (`web/src/app/page.tsx`) & Analytics Dashboard (`web/src/app/analytics/page.tsx`)**:
   - **Home (`/`)**: Action-first Daily Apply Sprint & Quick Triage experience composed of `web/src/components/home/` (`DailyApplyHub`, `MomentumBar`, `ApplySprintCard`, `ApplyKitPanel`, `QuickTriageDeck`, `DailyGoalCompleteCard`) backed by `web/src/lib/daily-sprint.ts`, the modular Gamification Engine (`web/src/lib/gamification/config.ts` & `engine.ts`), `getHomeSprintData()` in `queries.ts`, `/api/home/habit`, and `/api/jobs/[job_id]/screening-answer` (prompt built in `web/src/lib/screening/answer.ts`: general anti-AI style rules, the user's notes lead when given, saved facts always included, top-3 matching `answer_library` entries as reference, optional char limit auto-detected from the question and enforced by `fitToLimit`, revision mode via `currentAnswer` + `instruction`, temperature 1, output cleaned of em dashes/preambles). Defaults to `Quick Triage` while today's `locked_count_today < daily_apply_goal` (and unreviewed matches exist), persisting `locked_count_today` in `habit_state` (reset daily in `schedule_timezone`) and prompting with a confirmation modal to move into `Apply Sprint` once today's unified target is hit or triage completes. Gamification engine enforces 1+ application/day for streak continuation, default 1 Life (max 2) earned via 3+ daily triage reviews to protect missed days, and extensible XP/badge event transitions. Renders job descriptions via `MarkdownRenderer` (`compact`), with 1-click PDF download/preview, screening vault & AI Q&A helper, inline cover letter, and post-apply outreach nudge.
   - **Setup wizard (`/setup`, `components/setup/`)**: full-height split layout from `components/setup/SetupLayout.tsx` (`SetupSidebar`: gradient rail with logo, welcome text, vertical stepper incl. a "Your first jobs" item, theme toggle; `SetupMobileHeader` on phones; `SetupStepLayout`: fixed header with "Step N of 4" eyebrow, one scrolling body, fixed footer action bar; shared `setupPrimaryButton`/`setupSecondaryButton`/`setupGhostButton`/`setupCard`). Steps: 1 `Step1Database` · 2 `Step2AiEngine` (provider/model picker, numbered `keySteps` per provider from `modelCatalog.ts`, key auto-tested on paste with inline error) · 3 `Step3Resume` (required PDF upload → `POST /api/setup/upload-resume`, summary card from `summarizeResumeForSetup`; "Fix later in Resume Studio" sets localStorage `jobtrack:resume-review-pending` → home `ResumeReviewCard`) · 4 `Step4LookFor` (job-title chips 1–5, `LocationCombobox`, remote/hybrid/on-site chips, collapsed "More options" for job types + sources, Get hired fast / Find my dream job toggle (Dream Hunter saves a `dream_job_profile` pre-filled from the resume), one-line daily schedule "Runs daily at 7 PM on this computer · Change", "Run in the cloud with GitHub instead" → `GitHubAutomationDialog`). Step 4 pre-fills via `POST /api/setup/suggestions` (`lib/setup/searchSuggestions.ts`: one low-effort `callLLM` JSON call, rules fallback from latest title/location/skills; never fails the step). "Find my first jobs" saves preferences + strategy + schedule (`automation_mode` local/github/manual, enables the local schedule), calls `/api/setup/finish`, then `FirstRunScreen` triggers `/api/system/local-schedule` `run-now` and polls `GET /api/setup/first-run?since=` (derived by pure `deriveFirstRunStatus` in `lib/setup/firstRun.ts` from `automation_runs` + jobs scraped/scored since: searching → scoring (x of min(5, found, jobs_to_score_per_run)) → ready, or no_jobs ("Broaden my searches" back to step 4) / failed (plain reason via `friendlyRunError`, Try again)). `since` is stored in localStorage `jobtrack:first-run-since`; home `FirstRunBanner` follows the rest of the run (up to 2h) and hides the stale-scrape banner meanwhile. Step rules live in `lib/setup/setupSteps.ts` (`clampSetupStep` maps legacy stored steps 5/6 → 4; `resolvePendingSetupStep` = no DB → 1, no AI key → 2, no resume → 3, else 4; 1–5 job-title searches everywhere). `GitHubAutomationDialog` wraps `Step5GitHub` (`embedded` mode) and is also opened from Settings → Schedule when no fork is connected. During setup the navbar shows only the logo and theme toggle and the footer is hidden.
   - **App status pages**: `app/not-found.tsx` and `app/error.tsx` (Try again) use `components/shared/StatusScreen.tsx`, as do the job page's missing / failed states and `/error`.
   - **Navbar (`web/src/components/Navbar.tsx`)**: Frosted header with a segmented pill nav (sliding active highlight; icons-only at `md`, labels at `lg+`), a "today" widget (goal progress ring `applied/goal` + streak flame, linking Home) fed by `GET /api/home/habit` on every route change/tab focus and live via the `jobtrack:habit-changed` window event (`web/src/lib/habit-events.ts`, emitted by `DailyApplyHub`), search-mode badge, theme toggle and Settings gear; mobile uses a 2-column grid menu.
   - **Footer (`web/src/components/Footer.tsx`)**: Slim frosted bar matching the navbar: logo + ©, a plain one-line daily-goal nudge (from the `jobtrack:habit-changed` event the navbar emits after its fetch; `md+`), app version from `/api/system/health` linking to `/whats-new`, "Report a problem" (GitHub issues) and GitHub link.
   - **Settings (`/settings`, `web/src/components/settings/`)**: Aligned to `max-w-7xl` with a 2-column sticky sidebar (`SettingsSidebar.tsx`, 3 groups / 6 sections: `Job Search` default, `Match Criteria`, `AI Model`, `Schedule & Limits`, `Run History`, `Appearance`), shared UI primitives (`SettingsPrimitives.tsx`: `SettingsSectionHeader`, `SettingsCard`, `SettingsDisclosure`), backward-compatible `?tab=` routing (`resolveSettingsTab` aliases `cloud`/`automation` -> `schedule`), plain everyday copy with collapsible Advanced drawers, and a conditional floating dirty save bar (`SettingsStickyBar.tsx`). `ScheduleAndLimitsSettings.tsx` consolidates daily limits, cost estimation, scheduling, manual task triggers, and app updates.
   - **Home layout (redesigned to match navbar/footer)**: Shared styles in `web/src/components/home/home-ui.ts` (`homeCard`, pill `segmentTrack`/`segmentItem`, `iconPill`, `useDismiss`). `MomentumBar` is a single calm header row (today's applied-company slots, goal editor popover, streak-lives popover, follow-up/interview badges, Up-next chips on `xl+`, Smart/Fresh/Fast filter, Sprint/Triage switch); the navbar owns the goal count + streak number. `ApplySprintCard` (keyed by `job_id`) uses neutral cards with left-border accents and a sticky 3-step action bar (Resume → Apply → Mark applied, current step highlighted; Pass/Snooze icon buttons; pinned to card bottom on desktop, screen bottom on phones). `ApplyKitPanel` has tabs Copy details / Questions / Cover letter (Questions = `components/apply-kit/QuestionsTab`: a one-line "Saved answers" bar with copyable facts + Edit, then saved question cards with question, "Your take", char limit, auto-growing editable answer, Redo / Shorter / More casual chips, a "Change it like this" box, Undo toasts, Save to library, and "You answered something like this before" suggestions with Use as my take / Use exact; autosaves after 800 ms. `SavedAnswersDialog` (Facts | Saved Q&A tabs) is shared with Settings → Saved Answers) and a `variant="sheet"` used in a phone-only `AppDialog` bottom sheet opened from the action bar. `QuickTriageDeck` mirrors the card + sticky Pass/Later/Lock in bar with a single side panel (lock-in progress + ready-to-apply list). Goal reached: navbar "today" pill replays a `.goal-pulse` + `.goal-spark` burst (globals.css, disabled under `prefers-reduced-motion`) when the goal flips to done, and `DailyGoalCompleteCard` shows a calm win screen.
   - **Applied (`/jobs/applied`) — Application Tracker**: `web/src/components/jobs/tracker/` (`ApplicationTracker`, `TrackerRow`, `ApplicationDetail`, `SmartAction`, `AddStepDialog`, `OutcomeDialog`, `FloatingMenu`, `StageMenuItems`). Page loads every application once via `getAppliedTrackerJobs()` (no description column; falls back to legacy columns if migration `20261217_02_application_journey` isn't applied) and filters/sorts in the browser. Stages: active `applied → interviewing → offer`, closed `accepted / rejected / withdrawn / no_response` (`lib/applied-status.ts`). Steps live in `jobs.application_steps` (jsonb: type, at, done, feeling, note, contact); closing details in `jobs.application_outcome`. Rules (pure + unit-tested): interview step moves Applied→Interviewing, offer call → Offer, "I followed up" logs a `follow_up` step and clears `follow_up_at`, `next_event_at/label` always mirror the earliest planned step (`lib/application-steps.ts`, `POST /api/jobs/[job_id]/steps`). `getNextAction()` picks one smart action: review a past planned step → today's/next step → suggest No response after 30 quiet days → follow up after 7 days (Applied) / 5 days (after an interview step) or a due reminder → otherwise "waiting N days". Filters: Active (default) / Needs action / Applied / Interviewing / Offer / Closed (+sub-filter); `?view=` keeps the filter in the URL. Desktop split view (list | journey panel, each scrolls on its own); phones open the journey in a bottom sheet. Needs-action count also shows as a navbar badge on Applied (`needsActionCount` from `GET /api/home/habit`, live via `jobtrack:needs-action` event); Home intentionally has no separate needs-action pill. Analytics "Applied" counts all applications incl. closed; daily/14-day applied counts use `ALL_APPLIED_STATUSES`.
   - **Jobs page (`/jobs/tailored` "Ready to apply", `/jobs/top-matches` "Best matches", `/jobs/new` "New")**: each route renders `components/jobs/board/JobsBoardPage.tsx` (server: first 20 via `fetchJobList` in `lib/jobs-list.ts` + `getJobsTabCounts()`, which also returns `newTodayCount`/`matchesTodayCount` for the last 24h; a `?selectedJobId=` job outside the first batch is prepended) → `JobsBoard.tsx` (client). `/jobs` redirects to Ready to apply, else Best matches, else New; the navbar "Jobs" links to `/jobs`. Fixed header (plain progress headline, search / filter / refresh / "Add a job" import, pill tabs with counts and "+N" new-in-24h badges); list (400–430px) and selected-job pane scroll separately. Endless scroll loads 20 more via `GET /api/jobs/list?tab=&offset=&<filters>` (`fetchJobListFrom`, offset-based so removed rows don't cause gaps), with "That's all N" + next-list link at the end. Rows (`board/JobRow.tsx`): company avatar with new dot, title, company · location, New / work type / salary / Resume / Letter chips, score pill, hover "Not for me" (removes with Undo). ↑/↓ or j/k move the selection (kept in `?selectedJobId=`). Best matches has a Sort select (Best overall / Dream fit / Resume fit → `?sort=`). The pane is `details/JobDetailView.tsx` with `variant="pane"` (compact header with open-full-page, Open job post, interest switch, tool icons; apply checklist + match card side by side on `xl`, then the description); marking applied or passing removes the job and selects the next, Undo restores it. On phones tapping a row opens `/jobs/[id]` with a `source` back link. `TopMatchesList`, `JobsNavigationHeader`, `PaginationControls`, `SortOptions` and `JobListSkeleton` were removed.
   - **Job details (`/jobs/[job_id]`, `components/jobs/JobDetailsClient.tsx` → shared `details/JobDetailView.tsx` with `variant="page"`)**: full-height page, fixed header (back pill, company avatar, title, company with rating → company info, location / work type / level / salary chips with "Not specified" values hidden, source + found date, Interested / Not for me pill switch, primary "Open job post"); only the content scrolls. Two columns on `lg` (description left, 360px sidebar right; sidebar first on phones): `details/ApplySteps.tsx` checklist (Tailor resume → Cover letter (optional, opens the side panel) → Apply on their site → Mark as applied, next step highlighted; becomes a "You applied" card with the stage and a link to Applied), `details/MatchCard.tsx` (score ring + label, resume/dream fit, matched skills with "+N more", missing skills, "Good to know" red flags, tip from `actionable_advice`, score-again button), and a "More help" list (outreach drawer, interview prep, company info modal). Mark as applied fetches `GET /api/home/habit` and emits `jobtrack:habit-changed` so the navbar goal ring updates, with a toast showing today's progress and Undo.
   - **Cover letter side panel**: there is no cover letter page any more. `CoverLetterProvider` (`components/cover-letter/`, mounted in `app/layout.tsx`) exposes `useCoverLetter().openCoverLetter(job)` and renders `CoverLetterSheet` (Base UI dialog styled as a right-hand drawer, max 720px; full-width on phones). Opened from the job page, Top Matches, Applied journey panel, tailored resume editor and Home's Apply Kit. States: style picker (Confident / Leadership / Technical / Short note → tones `confident_professional`/`executive`/`technical`/`short_note`) + optional note → "Write my letter" (`POST /api/jobs/[job_id]/cover-letter`), writing skeleton with rotating steps, then a paper-style editor with autosave (PUT after 1.2s idle, flushed on blur/close/download), Saved / Not saved yet status, word count + read time, Copy letter, PDF (`/cover-letter/pdf?download=true`), quick edits (Shorter / Warmer / More confident / More specific) and a free-text change box, which send `currentLetter` so the AI revises the current draft instead of starting over (`generateCoverLetterWithLLM` `currentLetter` option), and a menu with Start over / Delete. Changes broadcast `jobtrack:cover-letter-changed` (`lib/cover-letter-events.ts`); `useHasCoverLetter()` keeps "Cover Letter ✓" marks live and Apply Kit updates its preview. `/jobs/[job_id]/cover-letter` redirects to `/jobs/[job_id]?coverLetter=1` (keeps `source`), which opens the panel.
   - **Analytics (`/analytics`, Navbar tab)**: Habit-first progress page in `web/src/components/analytics/` (server components except the client `ActivityHeatmap`; shared class strings in `analytics/ui.ts`, no "use client"). Fixed header (plain nudge line + job-list freshness pill), only the card area scrolls. Rows: `StreakCard` (streak/best/lives, last 7 days, today's goal bar, Apply now) · `WeekCard` (this week vs last week, Mon–Sun bars with goal line) · `TotalsCard` (all-time applications, next milestone, still open / need you); `ActivityHeatmap` (52-week calendar, levels none/some/goal met/double goal, hover/focus readout, last 18 weeks on phones); `OutcomesCard` (status stacked bar + legend linking `?view=`, and Applied → Heard back → Interviewed → Final round → Offer); `BestMatchesCard` (top 6 via `getTopScoredJobs(1, 6)`) and `JobPipelineCard` (New/Matched/Tailored from `getJobsTabCounts()`, waiting/closed chips, source split). All habit numbers come from `getAppliedTrackerJobs()` application dates in `schedule_timezone` + `reduceGameState` sync (same as navbar/Home); pure helpers in `web/src/lib/analytics.ts` (unit-tested).
   - Supporting queries in `web/src/lib/supabase/queries.ts`: `getAppliedJobsCountsLastNDays(days)` and `getLastScrapedAt()`.
   - All dashboard data fetches run in one `Promise.all` and fail soft (render zeros/empty states on error).
   - **Applied page (`/jobs/applied`, "Application Tracker")**: redesigned tracking view composed of `web/src/components/jobs/applied/` components (`AppliedStatsBar` clickable status-count cards, `AppliedJobCard` with company avatar/event/follow-up badges + expandable notes & timeline, `StatusChangeModal` contextual status form, `StatusTimeline`, `NotesEditor`; feedback and Undo via Sonner toasts) orchestrated by `web/src/components/jobs/AppliedJobsList.tsx`. Shared status helpers (status metadata, follow-up/event urgency, company avatars, date formatting) live in `web/src/lib/applied-status.ts`. Supports `followUpOnly=true` search param for the needs-attention filter and `sortBy=follow_up_at`.
6. **Resume Studio Architecture (shared components)**:
   - **Preview calibration (`web/src/lib/resume-preview.ts`)**: single source of truth for the 1:1 HTML preview mirror of the PDFKit engine — page dimensions (`PAGE_WIDTH_PX` 612 / `PAGE_HEIGHT_PX` 792), font-size scales, padding, line spacing, header-style resolution, `SECTION_LABELS`, and the `isRealValue` placeholder filter. Keep in sync with `web/src/lib/pdf.ts`.
   - **`ResumePreviewCanvas` (`web/src/components/resume/ResumePreviewCanvas.tsx`)** & **`PdfViewer` (`web/src/components/resume/PdfViewer.tsx`)**: reusable true 1:1 ATS live PDF preview powered by `react-pdf` and server-compiled PDFKit buffers (`/api/generate-resume`). Loaded via `dynamic(..., { ssr: false })` to eliminate Next.js/Turbopack SSR `DOMMatrix` errors; streams in-memory `Uint8Array` to eliminate blob URL response (0) exceptions. Renders authentic multi-page sheets with realistic paper shadows and natural spacing (identical to Acrobat/Chrome PDF viewers), live syncing indicator, zoom controls, and instant direct downloads. Used by both Master and Tailored studios.
   - **`ResumeStyleSidebar` (`web/src/components/resume-studio/ResumeStyleSidebar.tsx`)**: reusable pure-visual "Design & Style" panels (personas, presets, colors, typography, heading style, layout, margins, skills layout). Fully controlled via `onThemeChange` + persona callbacks. `showPersonaManagement=false` renders personas as read-only "apply a copy" sources (used by the tailored studio so global personas can never be activated/deleted from a per-resume context).
   - **Dynamic Resume Sections (`web/src/lib/resume-sections.ts` & `web/src/components/resume/ResumeFormFields.tsx`)**: Content owns `custom_sections` (`entries`, `tags`, `text` layouts with `always_include` tailoring toggle), `section_order`, `hidden_sections`, and `section_titles`, resolved via `resolveResumeSectionConfig(resume, theme)` (with legacy `theme.layout` fallback). Supports inline heading rename, section up/down reordering, optional section removal/1-click restore, and custom section creation directly in the Content editor while locking Core sections (`personal`, `experience`, `education`, `skills`). Generic grounding guardrails (`resume-tailor-guardrails.ts`) enforce `always_include`, anchor custom entry metadata, and audit `missing_skill_leak` across `custom_sections`.
   - **Master studio (`web/src/components/resume-studio/ResumeStudioClient.tsx`)**: slim orchestrator composing the above; saves content to `base_resume` and style to the selected persona (`resume_style_settings`). Redesigned to match the navbar: the client owns the fixed page header (title + plain subtitle, pill Content/Design switch, icon-only Edit only / Side by side / Preview only layout switch on `lg+`, "Tailoring" pill opening the AI defaults dialog, primary Download PDF); only the panes scroll. Preview auto-fits the panel width (ResizeObserver → `fitScale`) × user zoom (Fit, 60–160%), with a "Fit to 1 page" action when over one page. Saving uses the shared floating `components/shared/UnsavedChangesBar.tsx` (also used by Settings), shown only when content or design differs from the last save (`isDirty` JSON compare vs baseline refs + `savedVersion`), plus a `beforeunload` guard. Section cards (`ResumeFormUI` `SectionCard`) and item cards (`CollapsibleCard`) are neutral (no colored top/left borders; color only on the small section icon); section "Add …" buttons are neutral pills (icon-only on phones). Design tab (`ResumeStyleSidebar`) uses primary for selected states; personas are labelled "Saved styles" with Default / In preview badges and "Make default". The dual-mode `BulletListEditor` (interactive list view with auto-growing textareas and Enter/Backspace keyboard flow + freeform text mode for multi-line pasting) is unchanged.
   - **Tailored Resume Studio (`web/src/components/jobs/TailoredResumeStudio.tsx`)**: full-screen editor at `/jobs/[job_id]/resumes/[id]` (`/edit` permanently redirects here). Top bar: back (unsaved-changes guard: Save & close / Discard / Keep editing), company avatar + job title + company, match-score pill (with ▲/▼ change vs the starting score; opens Job fit), "Rewrite with AI" (regenerate dialog: length / focus / guidance via `POST /api/jobs/[job_id]/customize-resume`), Cover letter, Download (includes unsaved edits), primary "Apply" opening `application_url` (fallback `jobPostingUrl`). Editor panel starts closed; its open state is remembered in localStorage `jobtrack-tailor-editor-open` (desktop only); pill tabs Content / Design / Job fit; Escape closes the editor, then the page. Job fit tab = `components/jobs/tailored/JobFitPanel.tsx` (score + change, "Check my edits" → `POST /api/jobs/[job_id]/rescore`, keywords from the job split into missing (tap to copy) / included with an X of Y bar, how the AI tailored it from `curation_plan`, "Add from your main resume" for left-out roles/projects/sections, link to the job description); pure helpers in `lib/tailoring-fit.ts` (unit-tested). Inline per-item AI polish (`POST /api/jobs/[job_id]/tailor-assist`) and per-item Reset to Master unchanged. Preview uses the shared `components/resume/PreviewPane.tsx` (also used by Resume Studio: fit-to-width + zoom, page count warning above the length target, Fit to 1 page) with a Live / Saved PDF switch; the saved PDF view is `components/resume/SavedPdfView.tsx`, loaded with `next/dynamic` `ssr:false` (top-level react-pdf imports crash SSR with `DOMMatrix is not defined`). Saves (content + `theme_config` snapshot via `PATCH /api/customized_resumes/[id]`) use the shared floating `UnsavedChangesBar` (`zClass="z-[55]"` above the overlay); scoped to this resume only — master profile and global personas are never touched. Section header buttons inside `SectionCard` collapse to icons via container queries (`@container/section`).
7. **Job Navigation & Return-Route Contract (`source` query param)**:
   - Sub-pages (`/jobs/[job_id]`, `/jobs/[job_id]/resumes/[id]`) receive a `?source=<return-path>` query param containing the originating page and query string (e.g. `/jobs/new?selectedJobId=...` or `/jobs/applied`).
   - Back buttons on sub-pages resolve destination dynamically from `source` rather than hardcoded URLs or naive `router.back()`, preventing infinite browser history loops.
   - Master-detail lists (`TopMatchesList`) provide a dedicated "Full Page" button (`Maximize2`) in the right pane header for seamless transition into the standalone `/jobs/[job_id]` view.
   - Both the master-detail split pane (`TopMatchesList.tsx`) and the standalone page (`JobDetailsClient.tsx`) maintain 100% feature parity: AI Match Analysis (core skills, skill gaps, red flags, advice), Recruiter Outreach Note Copilot, and AI Interview Prep Copilot.

---

10. **Testing & CI**: `.github/workflows/ci.yml` runs typecheck, lint, Vitest and `next build` on every PR and push to `main`. Add a `*.test.ts` next to any pure logic you change (schedule, scoring, geo resolution, title relevance, guards). Location aliases of 3 chars or fewer match only exactly, and title/query matching is whole-word (`hasWordBoundaryMatch` in `title-relevance.ts`, shared by ATS and RemoteOK filters).

## 10. Synchronization & Migration Architecture

1. **GitHub Fork Sync (`.github/workflows/sync_upstream.yml` & `/api/system/fork-sync`)**:
   - Daily `sync_upstream.yml` runs `gh repo sync` with `GITHUB_TOKEN`, resolves the fork's default branch dynamically, uses a `concurrency` group, and emits an accurate diagnostic when `.github/workflows/*` changes require `workflow` scope or manual "Sync fork".
   - Users opting into GitHub Actions (Step 6 or Settings) persist `github_repo_owner` / `github_repo_name` / `automation_mode = 'github'` in `app_settings` (with `repo` + `workflow` PAT scopes) and can 1-click sync their fork via GitHub's `merge-upstream` API (`POST /api/system/fork-sync`).
1b. **Release Notes & What's New (`release-notes/`, `web/src/lib/whats-new/`, `/whats-new`)**:
   - Each branch keeps a user-facing notes fragment `release-notes/next/<branch>.md` (AGENTS.md Step 4; format in `release-notes/README.md`: optional `lead/title/summary` header, sections `### What's New` / `### Improved` / `### Fixed` / `### Before you update`, `- Title — text` bullets become icon cards with `<!-- icon: name -->`). Pure parser/merger/cleaner in `web/src/lib/whats-new/notes.ts` (no Node/React imports; unit-tested incl. v2.x parser compatibility).
   - CI (`web/scripts/release-notes.ts`, run by `release-please.yml` after a release is created, and by `release.yml`) sets the GitHub Release title (`JobTrack vX.Y.Z · <title>`) and body from `release-notes/<version>.md`, else the merged fragments, else the version's cleaned `CHANGELOG.md` section; `--finalize` then files the fragments as `release-notes/<version>.md` and the workflow commits that to `main`. Preview: `npx tsx web/scripts/release-notes.ts next`.
   - `/whats-new` (server page, `force-dynamic`, `?refresh=1` re-checks GitHub, `?updated=1` shows the "You're on JobTrack X" celebration with Back to work): "Update available" hero listing every newer release from `fetchRecentReleases()` with `UpdatePanel` (Update / Remind me tomorrow / Skip this version, git-local-edits stash checkbox, full-screen updating view; Vercel links to fork sync), then bundled notes for installed versions ≥ 3.0.0 (`loadBundledNotes`: `release-notes/<version>.md`, unfiled fragments count as the installed version in production, cleaned `CHANGELOG.md` otherwise; traced via `outputFileTracingIncludes`), fragments as a "Next release" draft in development, a version index on `lg+`, and an "Earlier versions" link. Linked from the footer version, Settings sidebar and the Settings app-updates card.
   - Update notices (`web/src/components/UpdateNotifier.tsx` in the root layout, replaces the old AppUpdateBanner modal/banner): shared status via `useUpdateStatus()` in `web/src/lib/app-update-client.ts` (one `GET /api/system/app-update` per page load; response includes `lastUpdate` from `.jobtrack/last-update.log` and the release `title`). One sonner toast per new version ("See what's new"), not on `/whats-new`, suppressed by skip/snooze (localStorage `jobtrack_skipped_version`, `jobtrack_update_snooze_until`, `jobtrack_update_toasted`); footer version shows a pulsing "Update" pill until installed or skipped. After an update (`jobtrack_whats_new_seen` older than the installed version, or no key plus a successful updater run in the last 7 days) the next page load goes once to `/whats-new?updated=1`; fresh installs just record the version. `runAppUpdate()` (in-app) POSTs `/api/system/app-update` (returns `updateId`, passed to the updater as `--update-id`) and follows `GET /api/system/update-status` (`<data dir>/.jobtrack/update-status.json`; served by the updater's own status server while the app is down) step by step; `UpdatePanel` shows the five steps and, on rollback, a "The update didn't apply" view with Try again and the log tail. Desktop (`window.jobtrackDesktop.installUpdate`) shows Download (with `onUpdateProgress` percent from electron-updater via `jobtrack:update-progress` IPC) → Install and restart.

2. **Release-Driven In-App Self-Updater, Portable & Desktop Packaging (`scripts/updater.mjs`, `scripts/build-portable.mjs`, `desktop/`)**:
   - `scripts/updater.mjs` (single self-contained file, copied to temp and run detached) runs five named steps — Download → Install → Build → Restart → Database — writing progress to `<data dir>/.jobtrack/update-status.json` (`id`, `state` running|succeeded|rolled-back|failed, `steps[]` with pending|active|done|skipped|warning|failed, `message`, `logTail`). In-app (`--restart`) it serves a self-contained progress page plus `/api/system/update-status` on the app port while the server is down, restarts, requires `/api/system/health` to report the target version within 90 s, then checks `/api/system/schema-status` (startup migrations already ran; pending ones become a warning pointing at the database note). Preflight: ~1 GB free disk, git local edits need `--stash`. Before changing anything it snapshots the install (`createSnapshot`: git HEAD/branch, or a backup of every file a ZIP overlay replaces plus the files it adds; `web/.next` moved to `.jobtrack/rollback/next`; portable uses `createPortableSnapshot`); any failure restores code, reinstalls packages if the lock changed, restores (or rebuilds) the previous build, restarts the old server and records `rolled-back`. Terminal runs (update.bat/sh) print a short ✓ checklist and the result; npm/build output goes to `.jobtrack/last-update.log`. Tested in `web/scripts/test-updater-and-scheduler.ts` (ZIP/Git/portable rollback, progress server).
   - Dev/Git/Archive launchers (`start.bat`, `start.sh`) reuse an already-running server on port `3000`, ensure dependencies (`web/.installed-lock-hash`) and `next build` (`web/.next/.jobtrack-build-version`) are ready, start `next start` (falling back to `next dev`), and poll `/api/system/health` before opening the browser.
   - **Phase 1 Portable Releases (`scripts/build-portable.mjs`, `scripts/portable-launcher.mjs`)**: CI (`release-assets.yml`) builds `Next.js standalone` (`npm --prefix web run build:standalone`), compiles workers (`web/dist-workers/*.cjs`), and bundles official Node.js v22 binaries into `JobTrack-portable-{win-x64,mac-arm64,mac-x64}.zip`. `updater.mjs --portable` swaps `app/` + `runtime/` atomically with rollback (zero `npm`/build), leaving OS App Data untouched.
   - **Phase 2 Electron Desktop App (`desktop/`, `electron-builder.yml`)**: Wraps the same standalone server (`ELECTRON_RUN_AS_NODE=1`) in a native window with system tray, Launch at Login, internal hourly scheduling (`desktop/src/scheduler.ts`), and `electron-updater` bridged to `window.jobtrackDesktop` (`app-update-client.ts`).
   - `GET /api/system/app-update` detects `installMode` (`git` | `archive` | `portable` | `electron` | `vercel`) and compares against GitHub Releases (`releases/latest`).
3. **Local OS Background Scheduler (`web/src/lib/system/local-scheduler.ts`, `web/scripts/run-scheduled-pipeline.ts`)**:
   - Default automation mode in Onboarding Step 6 (`Step6Automation.tsx`) — zero GitHub account required.
   - In Git/Archive/Portable modes, registers a hidden hourly OS task (`schtasks` + VBScript hidden runner on Windows, `launchd` `LaunchAgents` plist on macOS, `crontab` entry on Linux) executing `npm run pipeline` (or bundled `node` + `dist-workers/run-scheduled-pipeline.cjs` when packaged) protected by `.jobtrack/pipeline.lock` and logged to `automation_runs`. In Electron mode, delegates to `DesktopScheduler` in the system tray (synced via `JOBTRACK_DESKTOP_CONTROL_URL`).
   - Switching to `github` automatically unregisters the local OS task to prevent double runs; `instrumentation.ts` performs non-blocking missed-schedule catch-up on local startup when `automation_mode === 'local'`.
3. **Database Schema Doctor & Auto-Migrations (`web/src/lib/setup/migrations.ts`)**:
   - Tracks versioned migrations in Supabase `schema_migrations`.
   - `exec_migration(p_version, sql_query)` applies one migration atomically: it takes a `pg_advisory_xact_lock`, skips already-recorded versions, runs the DDL, then records the version itself. A migration can never be applied without being recorded.
   - The function is `SECURITY DEFINER` with `SET search_path = public, pg_catalog, pg_temp` (public first, so unqualified DDL targets the app schema) and is granted to `service_role` only.
   - `has_migration_booster()` is a read-only catalog probe used to detect the booster without executing DDL.
   - `GET /api/system/schema-status` is **read-only**; `POST` applies migrations. The banner never triggers DDL on page load.
   - `getMigrationStatus()` distinguishes `not_configured`, `unreachable`, `up_to_date`, and `pending`, so an offline or unconfigured project never shows a false update banner.
   - For legacy databases lacking the booster, `SchemaUpdateBanner` surfaces a 1-click modal with direct links to the user's Supabase SQL Editor (`/sql/new`).
4. **Migration entry points (all share `runPendingMigrations()`)**:
   - **App startup** — `web/src/instrumentation.ts` runs once per server process, so launching the app applies pending migrations automatically.
   - **Setup completion & verification** — `/api/setup/finish`, `/api/setup/supabase/verify`, and `/api/setup/supabase/configure` auto-apply pending migrations via booster so new or newly migrated installs never see false pending migration banners upon first launch.
   - **Cloud workflows** — every automation workflow runs `npm run migrate` (`web/scripts/migrate.ts`) before touching the database, so cloud-only users who never launch the app locally still receive schema updates. The step exits non-zero when migrations remain, failing the workflow loudly instead of running against a stale schema.
   - **Dashboard banner** — 1-click automated update when booster is installed (`exec_migration`), or manual SQL fallback with direct links to Supabase SQL Editor (`/sql/new`) if booster is missing.
5. **Adding a schema change (required workflow)**:
   - Update `supabase_setup/init.sql` **and** append a new entry to `ALL_MIGRATIONS` in `web/src/lib/setup/migrations.ts` with a new `YYYYMMDD_NN_*` id.
   - Always ensure `supabase_setup/init.sql`'s `INSERT INTO "public"."schema_migrations"` seeds all migration version ids so fresh installs report 0 pending migrations out of the box.
   - `init.sql` is the fresh-install path; `ALL_MIGRATIONS` is the upgrade path for existing users. Both must stay in sync.
   - Never edit an already-released migration id — existing databases have already recorded it and will skip it.
6. **What cannot be synced**: user data (jobs, settings, resumes) lives in each user's own Supabase project and is never overwritten. Only schema and reference/seed data propagate.


