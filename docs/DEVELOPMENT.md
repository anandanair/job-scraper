# Developing Shortlisted

Shortlisted is a Next.js 16 (React 19) app in TypeScript, with background workers, an Electron desktop shell and two database modes behind one data API. For the full technical reference (schema, APIs, conventions), read [`memory/context.md`](../memory/context.md). To contribute, see [`CONTRIBUTING.md`](../CONTRIBUTING.md).

## Architecture

```mermaid
graph TD
    subgraph Scraper ["Site readers (web/src/lib/scraper/)"]
        S[LinkedIn, CareersFuture,<br/>company boards, RemoteOK] -->|impit TLS + cheerio + node-html-markdown| S_MD[Markdown job postings]
    end

    subgraph WebApp ["Next.js 16 app (web/)"]
        UI[App Router UI / Electron window] -->|Pages| Pages["/, /setup, /jobs/*, /resume-studio, /analytics, /settings"]
        API[Route handlers /api/*]
        LLM[LLM gateway<br/>web/src/lib/llm/gateway.ts] -->|Gemini / OpenAI / Anthropic / Fireworks / OpenAI-compatible| AI_OPS[Scoring, intel, tailoring, copilots]
        PDF[ATS PDF engine<br/>web/src/lib/pdf.ts] -->|PDFKit, in memory| RES_PDF[ATS PDFs]
    end

    subgraph Data ["Data (supabase-js everywhere)"]
        DB[(On this computer: PGlite db-host<br/>or Supabase PostgreSQL)]
    end

    subgraph Workers ["Workers (web/scripts/, bundled to web/dist-workers/)"]
        W1[visit: search, sort, read, score]
        W2[customize-resumes]
        W3[job-manager]
        W4[parse-resume]
    end

    subgraph Automation ["Scheduling"]
        TRAY[Electron tray / OS scheduler] --> Workers
        GH[GitHub Actions cron<br/>Supabase mode only] --> Workers
    end

    S --> DB
    API --> DB
    Workers --> DB
```

- **Database:** by default a local PGlite database served by a detached db-host process (`web/src/lib/db/`). With **Sync across devices**, Supabase. App code uses supabase-js in both modes; in local mode a fetch translator turns PostgREST calls into SQL.
- **Live updates:** Supabase Realtime, or polling `/api/local/changes` in local mode.
- **Demo mode:** a second local database (`.shortlisted/demo/`) seeded from a typed fixture (`web/src/lib/demo/`). The `shortlisted_demo` cookie routes one browser's requests to it.

## Run from source

```bash
git clone https://github.com/anandanair/shortlisted.git
cd shortlisted
npm run install:web
npm run dev
```

Open [http://localhost:3000/setup](http://localhost:3000/setup).

- **Local database (default):** nothing to configure. Choose **On this computer** in setup. Data lives in `.shortlisted/db`; set `SHORTLISTED_DB_MODE=local` to skip the choice.
- **Supabase:** create a free project, run [`supabase_setup/init.sql`](../supabase_setup/init.sql) in the SQL Editor, then add to `web/.env.local`:
  ```env
  NEXT_PUBLIC_SUPABASE_URL="https://<YOUR_PROJECT_ID>.supabase.co"
  NEXT_PUBLIC_SUPABASE_ANON_KEY="sb_publishable_..."
  SUPABASE_SERVICE_ROLE_KEY="sb_secret_..."
  ```
  AI keys and preferences live in the `app_settings` table, not in env files.

## Commands

Run from the repository root:

```bash
# App
npm run dev              # dev server (http://localhost:3000)
npm run build            # production build
npm run start            # production server
npm run typecheck        # TypeScript (app + tests)
npm run lint             # ESLint + theme color token check
npm test                 # Vitest

# Packaging
npm run build:workers    # bundle workers into web/dist-workers/*.cjs
npm run build:portable   # portable bundle (-- --zip for an archive)
npm run build:desktop-resources
npm --prefix desktop run dist:win   # Windows installer (dist:mac on macOS)

# Pipeline
npm run visit            # one visit to the job sites (-- --now ignores the pace)
npm run customize        # tailor resumes for jobs marked as interested
npm run manage           # expire stale listings
npm run pipeline         # the hourly task: migrate → visit → tailor → check for closed jobs
npm run migrate          # apply pending database migrations
npm run parse-resume     # parse resume.pdf into base_resume

# README images
npm run screenshots      # see below
```

## GitHub Actions workflows (Supabase mode)

| Workflow | Schedule (UTC) | Purpose |
| :--- | :--- | :--- |
| [`scrape_jobs.yml`](../.github/workflows/scrape_jobs.yml) | `12 * * * *` | One visit to the job sites, for every site in the plan. Only one of its four jobs runs. |
| [`score_jobs.yml`](../.github/workflows/score_jobs.yml) | `17 */4 * * *` | Nothing: jobs are scored when they are read. Kept because a fork's sync can't change workflow files. |
| [`hourly_resume_customization.yml`](../.github/workflows/hourly_resume_customization.yml) | `47 */4 * * *` | Tailors resumes for jobs marked as interested. |
| [`job_manager.yml`](../.github/workflows/job_manager.yml) | `25 17 * * *` | Checks postings are still open and expires old ones. |
| [`sync_upstream.yml`](../.github/workflows/sync_upstream.yml) | `35 18 * * *` | Keeps forks in sync with upstream. |

The workflows skip themselves after you move your data to this computer.

Don't edit `scrape_jobs.yml` or `score_jobs.yml`: GitHub doesn't let the daily sync update workflow files, so a changed one stops the updates of every fork. Change what their commands do instead (`web/src/lib/system/github-visit.ts`).

## README screenshots and GIF

The README images are taken from demo mode, so they never show anyone's real data:

```bash
npm run build
npx --prefix web playwright install chromium   # once
npm run screenshots                            # or: npm run screenshots -- shots | gif | social | <shot name>
```

[`web/scripts/capture-screenshots.ts`](../web/scripts/capture-screenshots.ts) starts the production build on a temporary data folder, turns on demo mode, resets the sample data and writes to `docs/images/`:

- `<shot>-light.png` and `<shot>-dark.png` at 1440×900 @2×, used in `<picture>` tags
- `demo.gif`, the hero tour
- `social-preview.png` (1280×640), to upload in the repository's **Settings → Social preview**

To change what's shown, edit the demo fixture in `web/src/lib/demo/fixture/` or the shot list in the script.
