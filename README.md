# Shortlisted — Your AI Job Search Agent

<div align="center">

[![GitHub stars](https://img.shields.io/github/stars/anandanair/shortlisted?style=flat-square&logo=github)](https://github.com/anandanair/shortlisted/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/anandanair/shortlisted?style=flat-square&logo=github)](https://github.com/anandanair/shortlisted/network/members)
[![GitHub release](https://img.shields.io/github/v/release/anandanair/shortlisted?style=flat-square&color=indigo)](https://github.com/anandanair/shortlisted/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16%20(React%2019)-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20Realtime-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)

**Self-hosted, 100% TypeScript job discovery, daily apply workflow, grounded company intelligence, 3-stage AI resume tailoring, and 1:1 ATS PDF typesetting — available as a 1-click Desktop App for Windows & Mac (no Node.js or Git required), Portable ZIP, or \$0 cloud deploy on Vercel + Supabase.**

*Formerly **JobTrack** (`anandanair/job-scraper`). Existing installs keep working and move over by themselves.*

[Quick Start](#-quick-start) • [Screenshots](#-screenshots--walkthrough) • [Core Features](#-core-features) • [Daily Usage & Updates](#-daily-usage--updates) • [Architecture](#-architecture) • [Setup Wizard](#-6-step-setup-wizard-setup) • [CLI & Scripts](#-commands--scripts) • [Contributing](CONTRIBUTING.md)

<br />

[![Download Desktop App](https://img.shields.io/badge/⬇️%20Download-Desktop%20%26%20Portable%20App-2563EB?style=for-the-badge)](https://github.com/anandanair/shortlisted/releases/latest)
[![Deploy with Vercel](https://img.shields.io/badge/▲%20Deploy-with%20Vercel-black?style=for-the-badge)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fanandanair%2Fshortlisted&env=NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY,SUPABASE_SERVICE_ROLE_KEY)

<br />

<img src="docs/images/jobtrack-demo.gif" alt="Shortlisted Walkthrough" width="900" />

</div>

> **Using Shortlisted or forking for GitHub Actions?** Please consider leaving a **⭐ Star** on this repository — it helps other job seekers and open-source contributors discover Shortlisted!

---

## ✨ Why Shortlisted?

Most job tools either wrap a single ChatGPT prompt around a resume or require brittle Python/Selenium browsers. **Shortlisted** is an end-to-end, self-hosted career operating system built in pure TypeScript:

- **Zero coding setup on Windows & Mac** — Download the **Desktop Installer** (`.exe` / `.dmg`) or **Portable ZIP** with Node.js and all dependencies bundled inside.
- **No Python, Selenium, or Puppeteer bloat** — Native Chrome TLS (`JA3/JA4`) impersonation via `impit` + fast `cheerio` parsing + local `node-html-markdown` conversion.
- **No Supabase Storage buckets required** — ATS PDFs are compiled in-memory on demand via `PDFKit` in ~25ms directly from PostgreSQL.
- **Bring Your Own AI — Cloud or 100% Local** — Official SDK gateway for **Google Gemini**, **OpenAI** (Responses API), **Anthropic Claude**, **Fireworks AI**, and **OpenAI-Compatible** endpoints (**Ollama**, **OpenRouter**, **DeepSeek**, **Together AI**).
- **Grounded, Anti-Hallucination Tailoring** — A 3-stage pipeline preserves your exact career timeline while rewriting bullets using Google's XYZ formula without leaking target company names.

---

## 🚀 Quick Start

> **Before you start, you'll only need one free thing** (the in-app setup wizard walks you through it):
> - An **AI API key** *(such as a free [Google AI Studio](https://aistudio.google.com/) Gemini key, OpenAI, Anthropic, Fireworks, or local **Ollama**)*.
>
> Your jobs, resume and settings are kept **on your computer** by default — no database account needed. Want to use Shortlisted on more than one computer, or run searches in the cloud with GitHub? Pick **Sync across devices** in setup to use a free **[Supabase](https://supabase.com)** account instead.

### Option 1: Desktop App & Portable ZIP *(Recommended — No Node.js, Git, or Terminal Required)*

Download the latest release for your computer from **[GitHub Releases](https://github.com/anandanair/shortlisted/releases/latest)**:

- **Desktop App (Recommended — Native Window + System Tray, No Terminal Window):**
  - **Windows:** Download and run `Shortlisted-Setup-<version>.exe`
  - **macOS:** Download `Shortlisted-<version>-arm64.dmg` (Apple Silicon) or `Shortlisted-<version>-x64.dmg` (Intel) and drag **Shortlisted** to **Applications**
- **Portable App (Zero-Install ZIP, Opens in Your Browser):**
  - **Windows:** Extract `Shortlisted-portable-win-x64.zip` and double-click `Shortlisted.bat`
  - **macOS:** Extract `Shortlisted-portable-mac-arm64.zip` (or `mac-x64.zip`) and double-click `Shortlisted.command`

> **First-launch security prompt (unsigned builds):** Because releases are currently unsigned, Windows may show *"Windows protected your PC"* (click **More info → Run anyway**) and macOS may show *"Apple could not verify..."* (right-click the app → **Open**, or allow it under **System Settings → Privacy & Security**).

### Option 2: 1-Line Terminal Install *(Linux / Node.js Local Install)*

- **Windows (PowerShell):**
  ```powershell
  irm https://raw.githubusercontent.com/anandanair/shortlisted/main/install.ps1 | iex
  ```
- **macOS / Linux (Terminal):**
  ```bash
  curl -fsSL https://raw.githubusercontent.com/anandanair/shortlisted/main/install.sh | bash
  ```
*Checks Node.js, installs Shortlisted into `~/Shortlisted`, builds the production bundle, creates a Desktop/App shortcut (Windows, macOS & Linux), and opens `http://localhost:3000/setup`.*

### Option 3: 1-Click Serverless Cloud Deploy *(Free Tier Friendly)*

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fanandanair%2Fshortlisted&env=NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY,SUPABASE_SERVICE_ROLE_KEY)

- **UI & APIs:** Vercel
- **Database & Realtime:** Supabase (PostgreSQL — zero storage buckets needed)
- **Scheduled Workers:** GitHub Actions (on your fork)

---

## 📸 Screenshots & Walkthrough

<details open>
<summary><strong>1. Command Center Dashboard & Real-Time Pipeline Funnel</strong></summary>
<br />
<p align="center">
  <img src="docs/images/dashboard.png" alt="Shortlisted Dashboard & Pipeline Funnel" width="900" />
</p>
Track freshly scraped roles, top matches, tailored resumes ready to send, conversion funnel across LinkedIn / CareersFuture / RemoteOK / Direct ATS, and 14-day application velocity.
</details>

<details open>
<summary><strong>2. Top Matches Split-Pane with Skill Gap Analysis & AI Copilots</strong></summary>
<br />
<p align="center">
  <img src="docs/images/top-matches.png" alt="Top Matches Split Pane" width="900" />
</p>
Inspect matched core skills, missing skill gaps, detected red flags, and launch on-demand **Cover Letters**, **Recruiter Outreach Notes**, **AI Interview Prep**, **Tailored Resumes**, or **Company Intel** side-by-side.
</details>

<details open>
<summary><strong>3. Grounded Company Intelligence v2 (Glassdoor, HN, Reddit, GitHub & ATS Signals)</strong></summary>
<br />
<p align="center">
  <img src="docs/images/company-intel.png" alt="Company Intel v2 Modal" width="900" />
</p>
Verify company reputation before investing time: combines Glassdoor ratings, Wikidata firmographics, 30-day Hacker News & news pulse, 5-layer validated Reddit discussions, GitHub org activity, and an AI risk/culture dossier.
</details>

<details>
<summary><strong>4. Resume Studio — Master Vault & ATS Design Personas</strong></summary>
<br />
<p align="center">
  <img src="docs/images/resume-studio.png" alt="Resume Studio Design & Personas" width="900" />
</p>
Store a multi-page Master Career Data Vault, customize ATS typography/presets/margins/section ordering with saved personas, and verify output with a live 1:1 PDF preview (`react-pdf` + `PDFKit`).
</details>

<details>
<summary><strong>5. Application Tracker with Reminders & Timeline</strong></summary>
<br />
<p align="center">
  <img src="docs/images/applied-tracker.png" alt="Application Tracker" width="900" />
</p>
Filter by status (`Applied`, `Interviewing`, `Offer`, `Rejected`), flag follow-up reminders, schedule interview countdowns, and keep inline notes + full status transition history.
</details>

<details>
<summary><strong>6. Unified SDK LLM Gateway (Cloud & Local Ollama)</strong></summary>
<br />
<p align="center">
  <img src="docs/images/ai-engine-settings.png" alt="Unified SDK LLM Gateway Settings" width="900" />
</p>
Switch seamlessly between Gemini, OpenAI, Anthropic, Fireworks AI, or any OpenAI-compatible local/custom endpoint (`Ollama`, `OpenRouter`, `DeepSeek`) with built-in RPM throttling and monthly budget estimation.
</details>

---

## 🌟 Core Features

### 🔍 Multi-Source Pure TypeScript Scraper
- **LinkedIn (Guest Endpoints + Smart Global Funnel)**: Uses `impit` browser TLS (`JA3/JA4`) impersonation, adaptive pagination, deterministic hard filters, and chunked Phase 1 LLM title triage before fetching full descriptions.
- **Direct ATS Boards**: Scrapes **Greenhouse**, **Lever**, and **Ashby** public boards directly for your target companies.
- **RemoteOK**: Smart concept and role-synonym matching across engineering feeds (`?tag=engineer`, `?tag=dev`).
- **Singapore CareersFuture**: Typed REST API integration (automatically excluded when targeting non-Singapore locations).
- **Universal Job Importer (`/api/jobs/import`)**: Paste any job URL — extracts via Ashby/Greenhouse/Lever APIs or Schema.org `JobPosting` JSON-LD even for JS-rendered SPAs.
- **Safety First**: Enforces a hard `30 jobs/day` ceiling per platform (`SAFE_MAX_SCRAPE_PER_SOURCE = 30`) to prevent rate limits and IP blocks.

### 🎯 Dual-Mode AI Evaluation
- **Get Hired Fast** *(default)*: 100% ATS qualification fit (`resume_score`), optimized for low token usage and speed.
- **Dream Hunter**: 50/50 composite (`resume_score` + grounded `dream_score`) across **Craft/Stack (35 pts)**, **Workplace Mode (25 pts)**, **Seniority (20 pts)**, and **Culture/Glassdoor (20 pts)** — featuring **Semantic Seniority Downgrade Protection** (caps junior/intern mismatches at `<= 40`) and **Salary Floor Gating**.

### 📄 3-Stage Agentic Resume Tailoring & 1:1 ATS PDF Engine
1. **The Strategist**: Extracts role pain points, curates 8–15 matching skills, selects 1–3 strongest projects, and enforces an anti-hallucination forbidden list.
2. **The Copywriter**: Writes executive-grade ATS bullets using Google's XYZ formula in implied first-person resume voice without mentioning the hiring company name.
3. **Deterministic Validator & Rescorer**: Verifies timeline integrity (companies, titles, dates), caps length at 2 pages, strips formatting artifacts, and rescores fit.
4. **Tailored Resume Studio (`/jobs/[job_id]/resumes/[id]`)**: Edit tailored copy or per-application visual styling inline with live 1:1 PDF verification.

### 🤝 Daily Apply Workflow & On-Demand Career Copilots
- **Daily Apply Sprint & Streak Habit (`/`)**: Triage fresh matches (`Quick Triage`), lock in today's batch, set a daily application goal with streak tracking and lives, and apply step-by-step with the **Apply Kit** (resume PDF, screening answers, and cover letter side-by-side).
- **Application Journey Tracker (`/jobs/applied`)**: Track applications through `Applied → Interviewing → Offer` and outcomes (`Accepted`, `Rejected`, `Withdrawn`, `No response`), log interview steps and contacts, and get smart follow-up reminders.
- **Cover Letter Side Panel**: Opens alongside any job, the Apply Kit, or the tailored resume editor with configurable tones (`Confident Professional`, `Executive`, `Technical`, `Short Note`), quick revisions, live word count, and ATS PDF export.
- **Recruiter Outreach Copilot**: Generates a `<300`-char LinkedIn Connection Note, structured InMail/Cold Email, and Mutual Referral Request.
- **AI Interview Prep Copilot**: Persisted 1:1 guides with a 30-second elevator pitch, technical questions + focus areas, tailored STAR behavioral answers, and smart reverse questions.
- **Themes & Accessibility**: Light / Dark / System mode + 5 selectable color themes in **Settings → Appearance**.

### ⚡ Real-Time & Self-Maintaining
- **Supabase Realtime Updates**: A live toast notifies you the moment background scrapes or workflows finish, with a 1-click Refresh.
- **In-App Updates (`/whats-new`)**: Checks GitHub Releases, shows curated release notes, and updates in one click across **Desktop App**, **Portable ZIP**, **Git clones**, and **source ZIP installs** while keeping your credentials and data safe in OS App Data (`%APPDATA%\Shortlisted` / `~/Library/Application Support/Shortlisted`).
- **Local Background Scheduler**: Runs silently via the **Desktop App system tray** (with optional **Launch at Login**) or hidden **Windows Task Scheduler / macOS LaunchAgent / Linux cron** — zero GitHub account required (with optional 24/7 GitHub Actions cloud mode).
- **Automatic Schema Migrations**: Versioned SQL migrations (`schema_migrations`) apply automatically on startup and before scheduled runs.

---

## 🏗 Architecture

```mermaid
graph TD
    subgraph Scraper ["TypeScript Scraper Engine (web/src/lib/scraper/)"]
        S[scrape-jobs.ts] -->|impit TLS + cheerio + node-html-markdown| S_MD[Markdown Job Postings]
        S -->|Dynamic Settings| DB[(Supabase PostgreSQL + Realtime)]
    end

    subgraph WebApp ["Fullstack Next.js 16 App (web/)"]
        UI[App Router UI / Electron Window] -->|Pages| Pages["/, /setup, /jobs/*, /resume-studio, /analytics, /settings"]
        API[REST Route Handlers] -->|/api/*| DB
        LLM[Unified SDK LLM Gateway<br/>web/src/lib/llm/gateway.ts] -->|Gemini / OpenAI / Anthropic / Fireworks / Ollama| AI_OPS[Scoring, Intel, Tailoring & Copilots]
        PDF[ATS Typesetting Engine<br/>web/src/lib/pdf.ts] -->|In-Memory PDFKit 25ms| RES_PDF[ATS PDFs]
    end

    subgraph Workers ["TypeScript Batch Workers (web/scripts/ & dist-workers/)"]
        W1[score-jobs] -->|Evaluate Fit 0-100| DB
        W2[customize-resumes] -->|3-Stage Tailor & Theme Snapshot| DB
        W3[job-manager] -->|Availability & Expiry| DB
        W4[parse-resume] -->|PDF to Master Vault JSON| DB
    end

    subgraph Automation ["Desktop, Local OS & Cloud Automation"]
        TRAY[Electron Tray / OS Scheduler] -->|Compiled CJS or tsx| Workers
        GH[GitHub Actions Cron] -->|Auto-Migrate + Run| Workers
    end
```

---

## ☀️ Daily Usage & Updates

- **Desktop App (`.exe` / `.dmg`):** Open **Shortlisted** from your Start Menu / Applications. Closing the window minimizes it to the system tray / menu bar so background job checks keep running; toggle **Launch at Login** or **Run Pipeline Now** anytime from the tray menu.
- **Portable App (`.zip`):** Double-click `Shortlisted.bat` (Windows) or `Shortlisted.command` (macOS). It starts on an open localhost port (`3000+`) and opens your browser automatically.
- **Local Git / CLI Install:** Double-click your Desktop shortcut / [`start.bat`](start.bat) (Windows) or [`start.sh`](start.sh) (macOS/Linux), or run [`update.bat`](update.bat) / [`./update.sh`](update.sh) from a terminal.
- **In-App Updates (`/whats-new`):** When a new GitHub Release is published, Shortlisted notifies you with a toast and footer badge. Click **Update** on `/whats-new` to download, apply, and restart automatically. Your Supabase credentials and logs stay preserved in OS App Data (`%APPDATA%\Shortlisted` on Windows, `~/Library/Application Support/Shortlisted` on macOS) for packaged builds.
- **Automatic Schema Migrations:** Pending database migrations apply automatically on app launch, setup completion, and before scheduled runs (`npm run migrate`). Your jobs, settings, and resumes in Supabase are never overwritten.

---

## 🛠 Manual Developer Setup

```bash
# 1. Clone and install dependencies
git clone https://github.com/anandanair/shortlisted.git
cd shortlisted
npm run install:web
```

2. **Database**: nothing to do for the default local database — choose **On this computer** in setup (data lives in `.shortlisted/db`; set `SHORTLISTED_DB_MODE=local` to skip the choice). For Supabase instead: create a free project at [Supabase](https://supabase.com), open the **SQL Editor**, paste [`supabase_setup/init.sql`](supabase_setup/init.sql), and click **Run**.
3. **Supabase only — configure environment** in `web/.env.local` (all AI keys and preferences live in `app_settings`):
   ```env
   NEXT_PUBLIC_SUPABASE_URL="https://<YOUR_PROJECT_ID>.supabase.co"
   NEXT_PUBLIC_SUPABASE_ANON_KEY="sb_publishable_..."
   SUPABASE_SERVICE_ROLE_KEY="sb_secret_..."
   ```
   *(Optional root `.env` with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` if running worker CLIs from the repo root.)*
4. **Start the app**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000/setup](http://localhost:3000/setup).

---

## 🧙‍♂️ 6-Step Setup Wizard (`/setup`)

1. **Step 1 — Your data**: Keep it **On this computer** (default, nothing to sign up for; back up and restore in Settings → Data) or **Sync across devices** with a free Supabase project (enables GitHub cloud runs).
2. **Step 2 — AI Engine**: Pick **Gemini**, **OpenAI**, **Anthropic**, **Fireworks AI**, or **OpenAI-Compatible** (`Ollama`, `OpenRouter`, etc.), test live latency, and estimate monthly token costs.
3. **Step 3 — Job Preferences**: Configure prioritized search queries, global locations (with automatic LinkedIn `geoId` resolution), job types, and active sources (`LinkedIn`, `CareersFuture`, `Direct ATS`, `RemoteOK`).
4. **Step 4 — Search Strategy**: Choose **Get Hired Fast** or **Dream Hunter** (with stack preferences, dealbreakers, salary floor, and one-click auto-populate from your resume).
5. **Step 5 — Master Resume Studio**: Upload `resume.pdf` for AI structured extraction into your Career Data Vault and pick an ATS visual theme.
6. **Step 6 — Automation & Schedule**: Choose **On this computer** (runs automatically via the Desktop App system tray or Windows Task Scheduler / macOS LaunchAgent / Linux cron — zero GitHub account needed) or optionally connect **GitHub Actions** (`repo` + `workflow` scopes) for 24/7 cloud execution.

---

## 🤖 Automated GitHub Actions Workflows

| Workflow | Name | Schedule (UTC) | Purpose |
| :--- | :--- | :--- | :--- |
| [`scrape_jobs.yml`](.github/workflows/scrape_jobs.yml) | **Daily Job Scraper** | `12 * * * *` (hourly gatekeeper) | Evaluates your configured local timezone + missed-window catch-up; scrapes LinkedIn, CareersFuture, RemoteOK, and Direct ATS. |
| [`score_jobs.yml`](.github/workflows/score_jobs.yml) | **Job Scorer** | `17 */4 * * *` (every 4 hrs) | Scores newest unscored jobs against your master resume (and Company Intel in Dream Hunter mode). |
| [`hourly_resume_customization.yml`](.github/workflows/hourly_resume_customization.yml) | **Resume Customization** | `47 */4 * * *` (every 4 hrs) | Runs the 3-stage tailoring pipeline for qualifying top matches (excluding `Not Interested` jobs). |
| [`job_manager.yml`](.github/workflows/job_manager.yml) | **Daily Job Manager** | `25 17 * * *` (daily) | Verifies posting availability and expires listings older than 30 days. |
| [`sync_upstream.yml`](.github/workflows/sync_upstream.yml) | **Sync Fork with Upstream** | `35 18 * * *` (daily) | Keeps forks synced with upstream using `gh repo sync`. |

---

## 💻 Commands & Scripts

Run all commands from the repository root:

```bash
# Web Application
npm run dev              # Start Next.js dev server (http://localhost:3000)
npm run build            # Build production bundle
npm run start            # Start production server
npm run install:web      # Install web/ dependencies
npm run typecheck        # TypeScript check
npm run lint             # ESLint + theme color token guard
npm test                 # Run Vitest unit tests

# Packaging & Desktop Builds
npm run build:workers    # Compile background workers into web/dist-workers/*.cjs
npm run build:portable   # Build zero-Node portable bundle (-- --zip for archive)
npm run build:desktop-resources  # Stage standalone bundle for Electron
npm --prefix desktop run dist:win  # Build Windows .exe installer (or dist:mac on macOS)

# Job Scraper
npm run scrape           # Scrape active sources from Supabase settings
npm run scrape:force     # Bypass daily caps and calendar day limits
npm run test:scraper     # Run scraper diagnostic & live parity tests
npm run scrape -- --force --source linkedin --query "Frontend Engineer" --limit 10

# Automation Workers & Migrations
npm run score            # Score newest unscored jobs
npm run score:force      # Evaluate larger batch (up to 50 unscored jobs)
npm run customize        # Tailor resumes for qualifying top matches
npm run manage           # Expire stale listings & verify availability
npm run pipeline         # Run local scheduled pipeline (migrate -> check-schedule -> scrape -> score -> tailor -> manage)
npm run migrate          # Apply pending Supabase schema migrations
npm run parse-resume     # Parse resume.pdf into base_resume table
```

---

## 🤝 Contributing

Contributions are very welcome — especially new ATS/job board adapters, UI improvements, and bug fixes! See [`CONTRIBUTING.md`](CONTRIBUTING.md) for local setup, architecture boundaries, and pull request guidelines.

---

## 🤖 Instructions for AI Coding Agents

If you are an AI coding assistant (Antigravity, Claude Code, Cursor, Codex, Copilot) working in this repository:
- Read [`AGENTS.md`](AGENTS.md) for the non-negotiable operational protocol and guardrails.
- Read [`memory/context.md`](memory/context.md) for the complete technical architecture, database schema, and API reference.
- Log completed work in [`memory/progress_latest.md`](memory/progress_latest.md).

---

## 📄 License

Open-source under the [MIT License](LICENSE).
