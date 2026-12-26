# AI Agent & Pair Programming Protocol: Shortlisted

> [!IMPORTANT]
> **READ BEFORE WRITING ANY CODE OR EXECUTING TASKS**
> This repository uses a **Memory Bank system** located in [`memory/`](memory/).
> Follow the protocol below for all AI coding agents, GenAI tools, and pair-programming assistants.

---

## 1. Operating Protocol for AI Agents

Every AI assistant working in this repository MUST follow these three operational rules:

1. **Step 1: Read System Context First**:
   - Before planning, writing code, or running scripts, read [`memory/context.md`](memory/context.md).
   - This file contains the complete, up-to-date architecture, API endpoints, database schema, tech stack, and conventions.

2. **Step 2: Maintain Context Integrity**:
   - If your changes introduce new routes, modify database tables, alter environment variables, or update business logic, you **MUST update [`memory/context.md`](memory/context.md)** to keep it 100% current.

3. **Step 3: Log Progress in the Flight Recorder**:
   - After completing a ticket, bug fix, or feature, append a single table row to [`memory/progress_latest.md`](memory/progress_latest.md):
     `| YYYY-MM-DD | Task / Ticket | Status | 1-Sentence Summary | Key Files |`
   - Keep entries strictly to one concise table row to preserve context window efficiency.
   - If you need historical context on past decisions or recent changes, consult [`memory/archive/`](memory/archive/).

4. **Step 4: Write Release Notes for the Branch**:
   - Every branch that will become a PR (`feat`, `fix`, `perf`, `chore` with user-visible effect, any size) keeps **one notes fragment**: `release-notes/next/<branch-name>.md` (slashes become dashes, e.g. `feat/daily-apply-sprint` → `feat-daily-apply-sprint.md`). Create it with the first user-visible commit and update it as the work grows, like `memory/progress_latest.md`.
   - Write it for people who use Shortlisted, not developers: plain words, what they can now do or what works now, no commit scopes, file names or jargon. Format and examples: [`release-notes/README.md`](release-notes/README.md).
   - Only big releases set `title` / `summary` in the fragment header (add `lead: true` when it should headline the release). Small fixes need just a `### Fixed` bullet.
   - Skip the fragment only for changes users can't notice (tests, CI, refactors, docs for contributors).
   - Never write `release-notes/<version>.md` by hand for upcoming work: CI merges all fragments into it when the release is published, and the same notes appear on GitHub and in the app's **What's new** page.

---

## 2. Non-Negotiable Architectural Guardrails

### 🚨 Critical Boundaries
1. **NO Python Web Server / REST API**:
   - There is **no** Flask, FastAPI, Django, or Python HTTP server anywhere in this project.
   - All application APIs and server routes are **Next.js Route Handlers** in [`web/src/app/api/`](web/src/app/api/).
2. **Job Scraping 100% in TypeScript**:
   - The site readers are in [`web/src/lib/scraper/`](web/src/lib/scraper/), and a visit ([`web/scripts/visit.ts`](web/scripts/visit.ts), `npm run visit`) runs them: it searches, reads and scores jobs through the queue in [`web/src/lib/queue/`](web/src/lib/queue/). LinkedIn is read with `impit` for browser TLS (JA3/JA4) impersonation, `cheerio` parses HTML, and `node-html-markdown` makes Markdown locally with zero LLM API cost.
   - The repository is 100% pure TypeScript; there are no Python runtimes, virtual environments, or pip dependencies.
3. **TypeScript for Workers & Business Logic**:
   - Automation workers are TypeScript scripts in [`web/scripts/`](web/scripts/) executed via `tsx`:
     - Finding and scoring jobs: [`web/scripts/visit.ts`](web/scripts/visit.ts) (`npm run visit`)
     - Resume Customization: [`web/scripts/customize-resumes.ts`](web/scripts/customize-resumes.ts) (`npm run customize`)
     - Job Expiration / Status Manager: [`web/scripts/job-manager.ts`](web/scripts/job-manager.ts) (`npm run manage`)
     - Database Migrations: [`web/scripts/migrate.ts`](web/scripts/migrate.ts) (`npm run migrate`)
     - Resume Parsing: [`web/scripts/parse-resume.ts`](web/scripts/parse-resume.ts) (`npm run parse-resume`)
4. **Single Source of Truth for Configuration**:
   - What the user wants and how to look for it (kinds of work, search words, place, limits, likes, job sites) lives in the approved **search plan** (`search_plans`, `web/src/lib/plan/`). Searching and scoring both read it; read it through `loadRunPlan` / `getPlanState`, never from the old `app_settings` columns (kept only to make a first plan from).
   - AI settings (provider, model, API keys, RPM limits, budget), daily limits, the schedule and the LinkedIn filter options are stored in the **`app_settings`** table.
   - Background runs wait until a plan is approved (`isPausedForPlan` in `web/src/lib/plan/gate.ts`): call it in any new worker that searches, scores or tailors.
   - The TypeScript scraper dynamically fetches these settings at startup via `loadScraperSettings(supabase)`.
   - The LLM caller in `web/src/lib/llm.ts` reads `app_settings` as the exclusive source of truth for AI configuration.
5. **ATS PDF Generation**:
   - ATS-compliant PDF generation is implemented in TypeScript using **PDFKit** in [`web/src/lib/pdf.ts`](web/src/lib/pdf.ts).
   - Do not introduce Python PDF libraries (no ReportLab or Weasyprint).
6. **Frontend Stack**:
   - Next.js 16 (App Router), React 19, Tailwind CSS v4.
   - Client components must start with `'use client';`.
   - Path alias: `@/*` maps to `web/src/*`.
   - UI primitives come from shadcn/ui (`web/components.json`, generated into `web/src/components/ui/`). Add new ones with `npx shadcn@latest add <component>` from `web/`.
   - Dropdowns use `AppSelect` (`web/src/components/ui/app-select.tsx`, built on the shadcn/Base UI `select`). Never use a native `<select>`.
   - Checkboxes use `Checkbox` (`web/src/components/ui/checkbox.tsx`, Base UI; `checked` + `onCheckedChange`, wrap in a `<label>` for its text). Never use a native `<input type="checkbox">`.
7. **Plain, Human UI Copy**:
   - Across the entire app, write headings, labels, subtitles, buttons, and empty states in plain, everyday language that normal humans immediately understand.
   - Never use AI-sounding buzzwords, inflated phrasing, or marketing jargon; keep UI copy direct, simple, and consistent with existing tab and page names.
   - **As little text as possible.** No sentence under a page, tab or card title that explains what it is, and no status sentences on a page. Show a number, a chip or an icon button (with a `title` and `aria-label`), and put the details behind a tap, like `ReportButton` and its report. Words are only for problems the user has to fix, choices with consequences, and empty states.
8. **User Feedback = Sonner Toasts Only**:
   - Every short-lived message to the user (success, error, info, warning, undo, progress) **must** use `toast` from `sonner` (`import { toast } from "sonner"`). It renders through the single `<Toaster />` in `web/src/app/layout.tsx` (configured in `web/src/components/ui/sonner.tsx`). Never mount a second `<Toaster />`.
   - Do **not** build custom toast or notification components, `useState` message banners (`saveStatus`, `feedback`, `xxxError` text that only reports an action result), `setTimeout` auto-hide banners, or `window.alert`.
   - Use `toast.success` / `toast.error` / `toast.info` / `toast.warning`; add detail with `description`. For Undo or a follow-up step, use `action: { label, onClick }` (Undo toasts use `duration: 8000`). For long work, use `toast.loading(msg, { id })`, then `toast.success` / `toast.error` with the same `id`. Give a fixed `id` to toasts that must update in place (e.g. realtime updates).
   - Inline messages are allowed **only** for: form field validation next to the input, error screens that replace page content (e.g. "Job not found", "Failed to load PDF" with retry), and lasting page state (the schema update bar, sticky unsaved-changes bars, empty states).
9. **Theming: Semantic Color Tokens Only (Light / Dark / System)**:
   - Two independent per-browser choices: **light / dark / system** via `next-themes` (`web/src/components/providers/ThemeProvider.tsx`, class `dark` on `<html>`) and a **color theme** (palette) via `data-palette` on `<html>` (`web/src/lib/theme/use-palette.ts`; default `jade` "Fresh Start"; others `lagoon`, `berry`, `periwinkle`, `classic`). Every color is a CSS variable token in `web/src/app/globals.css`, so components never need `dark:` variants or palette checks.
   - Palette colors (neutrals, primary, streak) are defined only in `web/src/lib/theme/palettes.ts`; run `npm run theme:css` after editing it (a unit test fails if `globals.css` is stale). Status/tag hues are shared by all palettes.
   - **Never** use raw Tailwind palette colors (`bg-white`, `text-slate-700`, `border-emerald-200`, `from-indigo-500`, `bg-[#fff]`). `npm run lint` runs `lint:colors` (`web/scripts/check-theme-colors.ts`), which fails on them. Only `bg-black/NN` scrims and lines marked `theme-exempt` (with a reason) are allowed.
   - Neutrals: `bg-background` (page), `bg-card` / `bg-popover` (surfaces), `bg-muted` (subtle fills, hover rows), `bg-surface-raised` (chips, nested panels); text `text-foreground` > `text-foreground-secondary` > `text-muted-foreground` > `text-subtle-foreground`; borders `border-border`, `border-border-strong`, inputs `border-input`.
   - Brand/emphasis: `primary` (indigo: `bg-primary text-primary-foreground`, `bg-primary-soft text-primary-soft-foreground border-primary-border`, `text-primary`, `ring-ring`). Bold neutral buttons/badges: `bg-inverse text-inverse-foreground hover:bg-inverse-hover` (dark in light mode, light in dark mode).
   - Status and tag hues — `success`, `warning`, `danger` (`destructive` alias), `info`, `purple`, `violet`, `blue`, `teal`, `orange` — each have `{hue}` (solid fill and colored text/icons), `{hue}-foreground` (text on the solid fill), `{hue}-soft` (tinted background), `{hue}-soft-foreground` (text on the tint) and `{hue}-border`. Use opacity modifiers for variations (`hover:bg-primary/90`, `bg-success/12`); never put `text-white` on a colored fill — use its `-foreground`.
   - Habit moments (streaks, flames, daily-goal wins) use the `streak` family (`text-streak`, `bg-streak-soft text-streak-soft-foreground border-streak-border`), which changes with the color theme. Use `warning` only for real warnings.
   - Hero banners use soft tinted gradients derived from the palette: `bg-linear-to-r from-hero-{primary|streak|emerald|rose|sky}-start via-hero-…-mid to-hero-…-end border-hero-…-border text-foreground`. Charts use `chart-1` (= primary) … `chart-5`.
   - To force one theme on a subtree, add the `light` or `dark` class: resume paper previews use `light` (always white paper); terminals/code blocks use `dark` (always dark). The navbar has a one-click light/dark icon (`components/ThemeToggle.tsx`); color theme and System live in Settings → Appearance. App font is Figtree (`font-sans`).
10. **Two Database Modes, One Data API (Local PGlite / Supabase)**:
   - All data access goes through supabase-js from `createSupabaseServerClient()` / `createSupabaseStaticClient()` (`web/src/utils/supabase/server.ts`). Never use `pg` or raw SQL for app data outside `web/src/lib/db/local/`; in local mode those clients run through the translator in `web/src/lib/db/local/rest/`.
   - A query that uses a PostgREST feature the translator doesn't support yet fails loudly in local mode (`PGRST100`). Add the support **and** a contract test in `web/src/lib/db/local/rest/localFetch.test.ts` in the same change.
   - Every migration (`ALL_MIGRATIONS`, `init.sql`) must also run on PGlite: no `CREATE EXTENSION`, nothing Supabase-only beyond the shimmed roles, publication and schemas. `bootstrap.test.ts` checks this.
   - Local clients share one PGlite session through the db-host: send one statement per request with inlined literals. Never use `SET`, bind parameters or multi-statement transactions from a local client.
   - A new table must be added to `MOVE_TABLES` (`web/src/lib/db/move/tables.ts`) in foreign-key order, or the move between Supabase and this computer leaves it behind; `copy.test.ts` fails until it is.
   - Browser live updates use `subscribeToTable()` (`web/src/lib/realtime/subscribe.ts`), never a raw Supabase channel. A new table needs a `change_log` trigger (a new `LOCAL_MIGRATIONS` entry) and an entry in `CHANGE_TABLES`.
   - Details: [`memory/context.md`](memory/context.md) §11.

---

## 3. Standard Commands

Always run commands from the project root:

| Command | Action | Implementation |
| :--- | :--- | :--- |
| `npm run dev` | Starts Next.js development server on `http://localhost:3000` | `npm --prefix web run dev` |
| `npm run build` | Builds the Next.js production bundle | `npm --prefix web run build` |
| `npm run start` | Starts Next.js production server | `npm --prefix web run start` |
| `npm run install:web` | Installs dependencies for the `web/` application | `npm --prefix web install` |
| `npm run visit` | One visit to the job sites: search, read, score (`-- --now` ignores the pace) | `npm --prefix web run visit` |
| `npm run scrape` | The same visit, under the name GitHub's workflow uses | `npm --prefix web run scrape` |
| `npm run score` | Does nothing any more; kept for GitHub's workflow | `npm --prefix web run score` |
| `npm run customize` | Tailors resumes for jobs marked as interested | `npm --prefix web run customize` |
| `npm run manage` | Checks job availability & expires inactive jobs | `npm --prefix web run manage` |
| `npm run migrate` | Applies pending database schema migrations | `npm --prefix web run migrate` |
| `npm run parse-resume` | Parses `resume.pdf` into structured JSON | `npm --prefix web run parse-resume` |
| `npm run typecheck` | TypeScript check (`tsc --noEmit`) | `npm --prefix web run typecheck` |
| `npm run lint` | ESLint flat config (`web/eslint.config.mjs`; `next lint` was removed in Next 16) + `lint:colors` theme-token guard | `npm --prefix web run lint` |
| `npm test` | Vitest unit tests (`web/src/**/*.test.ts`) | `npm --prefix web run test` |

---

## 4. Environment Variables Reference

- `web/.env.local` (or root `.env`):
  - `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `SHORTLISTED_DB_MODE` (`local` | `supabase`; written by setup. Missing = Supabase when credentials exist)
  *(Note: AI settings and API keys live only in the `app_settings` table; job preferences live in the approved search plan, `search_plans`)*

For in-depth details on database schemas, types, and component architectures, see [`memory/context.md`](memory/context.md).

---

## 5. Commits & Releases

- Commit messages **must** follow Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:` …; `feat!:` or a `BREAKING CHANGE:` footer for breaking changes). They decide the next version and the release notes.
- Every push to `main` updates a `chore(release): vX.Y.Z` PR (`.github/workflows/release-please.yml`): `feat` → minor, `fix` → patch. Only `feat`, `fix`, `perf` and `revert` appear in `CHANGELOG.md`.
- Merging the release PR tags `vX.Y.Z` and creates the GitHub Release as a **draft**; `release-assets.yml` builds every package and publishes it only when all files are uploaded (a failed build leaves it a draft: fix and re-run *Build Release Packages* for the tag). Only then does every user's in-app updater offer it. Never bump `package.json` or edit released `CHANGELOG.md` sections by hand.
- To add upgrade notes or migration callouts, edit `CHANGELOG.md` inside the release PR just before merging.
- Release notes come from the notes fragments in `release-notes/next/` (see Step 4). When a release is published, CI merges them into the GitHub Release body, files them as `release-notes/<version>.md` on `main`, and the in-app **What's new** page (`/whats-new`) shows them. A release with no fragments falls back to its cleaned `CHANGELOG.md` section. Preview the merged notes any time with `npx tsx web/scripts/release-notes.ts next`.
