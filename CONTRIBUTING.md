# Contributing to Shortlisted

Thank you for helping improve **Shortlisted**! Whether you are adding a new job board scraper, fixing an edge case, or polishing the UI, this guide covers everything you need to get started.

---

## Architecture Guardrails

Before making changes, please read [`AGENTS.md`](AGENTS.md) and [`memory/context.md`](memory/context.md). Key boundaries:

1. **100% TypeScript**: The Next.js app, scrapers, batch workers, and PDF generator (`PDFKit`) are all pure TypeScript. Do not introduce Python runtimes or external headless browser binaries.
2. **Configuration Source of Truth**: User preferences, search queries, and AI provider credentials live in Supabase `app_settings` — not `.env` files.
3. **Database Schema Changes**: If you add or alter tables/columns, you **must** update both [`supabase_setup/init.sql`](supabase_setup/init.sql) (including seeding the new version in `schema_migrations`) and append a versioned migration (`YYYYMMDD_NN_*`) to `ALL_MIGRATIONS` in [`web/src/lib/setup/migrations.ts`](web/src/lib/setup/migrations.ts).

---

## Local Development Setup

```bash
git clone https://github.com/anandanair/shortlisted.git
cd shortlisted
npm run install:web
```

1. Create a free [Supabase](https://supabase.com) project and run [`supabase_setup/init.sql`](supabase_setup/init.sql) in the SQL Editor.
2. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to `web/.env.local`.
3. Run the dev server:
   ```bash
   npm run dev
   ```

---

## Adding a New Job Board or ATS Scraper

Scraper adapters live under `web/src/lib/scraper/` and are orchestrated by [`web/scripts/scrape-jobs.ts`](web/scripts/scrape-jobs.ts):

1. Respect `SAFE_MAX_SCRAPE_PER_SOURCE = 30` and rate-limit backoffs.
2. Convert HTML descriptions locally with `node-html-markdown` (never spend LLM tokens on raw HTML cleanup).
3. Reuse `getExistingJobsCache` to avoid duplicate work and preserve original `scraped_at` timestamps.
4. Run diagnostics before opening a PR:
   ```bash
   npm run test:scraper
   npm run build
   ```

---

## Pull Request Checklist

- [ ] `npm run build` completes with zero TypeScript or Next.js build errors.
- [ ] Any scraper changes pass `npm run test:scraper`.
- [ ] Any schema changes update both `supabase_setup/init.sql` and `web/src/lib/setup/migrations.ts`.
- [ ] No API keys, personal resume data, or `.env` files are committed.
- [ ] Screenshots or brief test notes are included for UI changes.
