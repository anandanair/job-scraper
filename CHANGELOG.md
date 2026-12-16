# Changelog

All notable changes to **JobTrack** are documented in this file.

## [2.3.1](https://github.com/anandanair/job-scraper/compare/v2.3.0...v2.3.1) (2026-12-16)


### Fixed

* **models:** retire old DeepSeek V4.1 Flash and route it to 1214 ([a03e8d6](https://github.com/anandanair/job-scraper/commit/a03e8d6ea9d26d2dfe1852994e504d08ccf36876))
* **models:** retire old DeepSeek V4.1 Flash and route it to 1214 ([31eec77](https://github.com/anandanair/job-scraper/commit/31eec77a78d462d28766d4fda285be193f63ee91))

## [2.3.0](https://github.com/anandanair/job-scraper/compare/v2.2.0...v2.3.0) (2026-12-15)


### Added

* **models:** refresh model catalog for December 2026 ([eedab26](https://github.com/anandanair/job-scraper/commit/eedab26cefed156c70fb21e84fb5b37786ea09dc))


### Fixed

* **llm:** don't send disabled thinking to always-on Claude models ([72b7649](https://github.com/anandanair/job-scraper/commit/72b76495f94244d4e316147c18cc246e2b87d97a))

## [2.2.0] — 2026-12-12

### Security

- **Local-only by default**: JobTrack now listens on `127.0.0.1` only and rejects requests from other websites (CSRF) and unknown hostnames (DNS rebinding). To reach it from another device, start it with `-H 0.0.0.0` and set `JOBTRACK_ALLOWED_HOSTS=<hostname>`.
- **Secrets stay on the server**: your AI API key and Supabase service-role key are no longer sent to the browser. Settings shows a masked hint (`••••abcd`); leave the field blank to keep the saved key. Changing the AI provider or endpoint without entering a new key now clears the saved key.
- **Database access locked down**: the browser key can now only read `jobs` and `automation_runs` (for live updates); all writes go through the server.
- **Safer job import**: imported URLs can no longer reach private or internal network addresses.

### Fixed

- **Tailored resume scores**: automated tailoring re-scored resumes against a blank job description. Scores are now computed against the real job, follow the scoring rubric in code, and a genuine Dream score of 0 is kept.
- **Top Matches**: the Dream score and company intel no longer disappear after generating a tailored resume.
- **Schedule drift**: a manual scrape no longer pushes the daily scheduled run to just after midnight.
- **Location matching**: places such as "Austin", "Berlin" or "San Francisco, CA" are no longer mapped to India or Canada.
- **Title relevance**: searches like "AI Engineer" no longer approve unrelated titles such as "Maintenance Engineer".
- **Scoring queue**: jobs that repeatedly fail AI scoring no longer block newer jobs.
- **Updater**: in-app updates now work from install folders containing spaces (Windows) and no longer remove packages needed to rebuild.

### Upgrade notes

- If the server log shows `[JobTrack] SECURITY: NEXT_PUBLIC_SUPABASE_ANON_KEY equals the service-role key`, replace it with your project's anon/publishable key in `web/.env.local`, rotate the service-role key in Supabase, and restart.

### Database Migrations

- `20261212_01_lockdown_anon_access`: read-only browser access to `jobs` / `automation_runs`; no browser writes.
- `20261212_02_job_score_attempts`: adds `jobs.score_attempts` and `jobs.last_score_error`.

## [2.1.2] — 2026-12-07

### Fixed

- **Windows Installer Launch Failure (`Missing script: "added"`)**: Fixed `scripts/launch-helper.mjs` inheriting `npm` stdout during `--ensure-build`, which polluted the captured run mode (`start` / `dev`) in `install.ps1`, `install.sh`, `start.sh`, and `install.bat`. Child `npm` output now streams to `stderr`, and all launchers validate the resolved script before starting Next.js.
- **Native `impit` Binding Build & Runtime Resilience**: Replaced eager top-level `impit` imports and instantiations with a lazy loader (`web/src/lib/impit-client.ts`) that falls back cleanly to standard Node `fetch()` if native `.node` bindings cannot load (e.g., blocked by Windows Security or missing Visual C++ Redistributable), preventing `next build` crashes on `/api/companies/[company]/intel` and keeping all API routes and workers operational.
- **Git-less & Downloads Install Hardening**: Added best-effort `Unblock-File` for ZIP/Downloads installs on Windows (`install.ps1`, `install.bat`) and safe path quoting in `install.ps1`'s browser opener.

## [2.1.1] — 2026-12-06

### Highlights

- **In-App Updates & What's New Modal**: Added a non-blocking update banner and release notes modal with 1-click **Update Now & Restart** (supporting both Git clones and ZIP installs via `scripts/updater.mjs`).
- **Local Background Scheduling (Default)**: Added a hidden hourly OS scheduled pipeline (`run-scheduled-pipeline.ts` + Windows Task Scheduler / macOS LaunchAgent / Linux cron) as the new Step 6 default—no GitHub account required—while keeping GitHub Actions optional with 1-click **Sync Fork**.
- **Faster Local Startup & Cross-OS Shortcuts**: Launchers (`start.bat`, `start.sh`) now pre-build and run `next start`, reuse port `3000`, poll `/api/system/health` before opening the browser, and create Desktop/App shortcuts on macOS & Linux as well as Windows.
- **Realtime Execution Logs & SSE Terminal**: Replaced log polling in `ExecutionLogsTab` and `ExecutionLogModal` with Supabase Realtime (`automation_runs`) + live SSE stdout streaming (`/api/system/trigger-workflow?stream=true`).

### Fixed

- Fixed ZIP installs skipping updates on launch and prevented GitHub Actions workflow edits from silently breaking fork sync diagnostics.

### Database Migrations

- `20261206_03_automation_mode_and_fork_metadata`: Added `automation_mode`, `github_repo_owner`, and `github_repo_name` to `app_settings`.
- `20261206_04_realtime_automation_runs`: Added read-only RLS and `supabase_realtime` publication for `automation_runs`.

## [2.1.0] — 2026-12-06

### Highlights

- **Dynamic Custom Resume Sections**: Create custom sections (`Structured Entries`, `Tag List`, or `Freeform Text`) from blank or 7 templates (_Publications_, _Awards & Honors_, _Volunteering & Leadership_, _Patents_, _Talks & Conferences_, _Open Source_, _Security Clearances & Licenses_), switch custom section layouts non-destructively, toggle **Always Include in Tailored Resumes**, rename sections inline, reorder body sections in Content (`Design & Style` stays purely visual), and remove/restore optional sections while Core sections stay locked.
- **Customizable Online Profiles & Links**: Upgraded static links to an ordered customizable list with presets (_LinkedIn_, _GitHub_, _Portfolio_, _Google Scholar_, _Kaggle_, _Dribbble_, _Medium_, _X / Twitter_, _Hugging Face_, custom labels), reorder/delete controls, and clickable hyperlinks across all 3 ATS PDF header styles (`stacked_left`, `stacked_center`, `split_twocol`) and Cover Letters.
- **High-Precision AI Tailoring & Studio Freedom**:
  - Added **Default AI Tailoring Preferences** (`1-Page`, `2-Page`, `Auto`; tone presets; custom AI guidance) via a dedicated **`AI Defaults`** dialog in **Master Resume Studio** and per-job overrides via in-place **`Regenerate AI`**.
  - Added dynamic per-role bullet budgeting (`target_bullets`: 1–5) in 3-stage tailoring and a **`Job Fit & Master`** tab (with live-draft **Rescore Draft**, keyword coverage, Stage 1 curation rationale, **Pull from Master**, and **Reset to Master**).
  - Added **Inline AI Micro-Rewrites** (`/api/jobs/[job_id]/tailor-assist`) with 1-click _Shorten_, _Quantify Impact_, _Align Keywords_, and _Custom_ polish across Summary, Experience, Projects, and Custom Entries.
  - Added per-item **Pin** / **Hide** toggles, header customization (`Professional Title`, `Header Note`, `Hide Phone`, `Hide Location`), **`Auto-Fit 1 Page`**, and a prominent **`Edit Resume`** CTA in Tailored Resume Studio.
- **Grounded Tailoring Guardrails & Parser Upgrades**: Enforced Truthful Bridge identity provenance and cross-domain anti-title-inflation/tenure-fusion guardrails (`test:tailor` suite + PDF smoke tests), plus custom section and dynamic link extraction in `parse-resume` and career copilots.

### Fixed

- Fixed **Bullet Editor** bugs where clicking **Add Bullet** or typing `Space` inside an empty bullet was stripped by eager list normalization.
- Fixed GitHub Actions `get-scrape-matrix` CI step failing on `@/` path alias resolution when invoked from repository root.

### Database Migrations

- `20261206_01_custom_resume_sections`: Added `custom_sections`, `section_order`, `hidden_sections`, and `section_titles` (`jsonb`) to `customized_resumes`.
- `20261206_02_tailoring_freedom_and_metadata`: Added `tailoring_preferences`, `professional_title`, `header_note`, `hide_phone`, and `hide_location`, plus `curation_plan` (`jsonb` / `text` / `boolean`) to `customized_resumes`.

## [2.0.0] — 2026-12-02

### Highlights

- **100% Pure TypeScript Stack**: Retired legacy Python scraper/PDF backends in favor of `impit` (Rust Chrome TLS/JA3/JA4 impersonation), `cheerio`, `node-html-markdown`, `tsx` workers, and in-memory `PDFKit` streaming (zero Supabase Storage buckets required).
- **Multi-Source Smart Global Funnel**: Added **Direct ATS boards** (Greenhouse, Lever, Ashby), **RemoteOK** concept/synonym matching, **Universal Job Importer** (Ashby/Greenhouse/Lever API + Schema.org JSON-LD), and chunked Phase 1 LLM title triage across LinkedIn & CareersFuture.
- **Grounded Company Intelligence v2**: Two-stage intelligence combining Wikidata entity resolution, Glassdoor ratings & reviews, 30-day news & Hacker News pulse, 5-layer validated Reddit threads, GitHub org activity, ATS hiring snapshots, and synthesized AI dossiers.
- **Dual-Mode AI Evaluation**: Choose between **Get Hired Fast** (100% ATS fit) and **Dream Hunter** (50/50 ATS + grounded Dream Checklist with semantic seniority downgrade protection and salary floor gating).
- **Unified Official-SDK LLM Gateway**: Supports **Google Gemini**, **OpenAI** (Responses API), **Anthropic Claude**, **Fireworks AI**, and **OpenAI-Compatible** endpoints (**Ollama**, **OpenRouter**, **DeepSeek**, **Together AI**) with capability-aware reasoning effort and budget estimation.
- **3-Stage Agentic Resume Tailoring & Dual Studios**: Strategist → Google XYZ Copywriter → Deterministic Validator & Rescorer, paired with a full-screen **Master Resume Studio** and **Tailored Resume Studio** with live 1:1 PDF preview.
- **On-Demand Career Copilots & Application Tracker**: Added Cover Letter Studio (with ATS PDF export), Recruiter Outreach Copilot, AI Interview Prep (with STAR answers), Application Tracker with follow-up reminders & status timeline, Supabase Realtime update banners, and live local execution logs.
- **Zero-Friction Onboarding & Self-Updates**: Added 1-line installers (`install.ps1`, `install.sh`), auto-updating launchers (`start.bat`, `start.sh`), daily fork sync (`sync_upstream.yml`), and automatic versioned database migrations (`schema_migrations`).
