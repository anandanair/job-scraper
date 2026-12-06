# Changelog

All notable changes to **JobTrack** are documented in this file.

## [2.1.0] — 2026-12-06

### Highlights
- **Dynamic Custom Resume Sections**: Create custom sections (`Structured Entries`, `Tag List`, or `Freeform Text`) from blank or 7 templates (*Publications*, *Awards & Honors*, *Volunteering & Leadership*, *Patents*, *Talks & Conferences*, *Open Source*, *Security Clearances & Licenses*), switch custom section layouts non-destructively, toggle **Always Include in Tailored Resumes**, rename sections inline, reorder body sections in Content (`Design & Style` stays purely visual), and remove/restore optional sections while Core sections stay locked.
- **Customizable Online Profiles & Links**: Upgraded static links to an ordered customizable list with presets (*LinkedIn*, *GitHub*, *Portfolio*, *Google Scholar*, *Kaggle*, *Dribbble*, *Medium*, *X / Twitter*, *Hugging Face*, custom labels), reorder/delete controls, and clickable hyperlinks across all 3 ATS PDF header styles (`stacked_left`, `stacked_center`, `split_twocol`) and Cover Letters.
- **High-Precision AI Tailoring & Studio Freedom**:
  - Added **Default AI Tailoring Preferences** (`1-Page`, `2-Page`, `Auto`; tone presets; custom AI guidance) via a dedicated **`AI Defaults`** dialog in **Master Resume Studio** and per-job overrides via in-place **`Regenerate AI`**.
  - Added dynamic per-role bullet budgeting (`target_bullets`: 1–5) in 3-stage tailoring and a **`Job Fit & Master`** tab (with live-draft **Rescore Draft**, keyword coverage, Stage 1 curation rationale, **Pull from Master**, and **Reset to Master**).
  - Added **Inline AI Micro-Rewrites** (`/api/jobs/[job_id]/tailor-assist`) with 1-click *Shorten*, *Quantify Impact*, *Align Keywords*, and *Custom* polish across Summary, Experience, Projects, and Custom Entries.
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
