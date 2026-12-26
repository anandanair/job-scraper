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

Scraper adapters live under `web/src/lib/scraper/` and a visit runs them ([`web/src/lib/queue/find.ts`](web/src/lib/queue/find.ts) searches, [`read.ts`](web/src/lib/queue/read.ts) opens a job):

1. Keep to the daily limits in [`web/src/lib/queue/pace.ts`](web/src/lib/queue/pace.ts) and wait when a site says to slow down.
2. Convert HTML descriptions locally with `node-html-markdown` (never spend LLM tokens on raw HTML cleanup).
3. Give every job a stable listing id, so the queue knows which ones it has seen.
4. Add tests with a saved page or answer from the site, and run these before opening a PR:
   ```bash
   npm test
   npm run build
   ```

---

## Pull Request Checklist

- [ ] `npm run build` completes with zero TypeScript or Next.js build errors.
- [ ] Changes to a site reader come with a test.
- [ ] Any schema changes update both `supabase_setup/init.sql` and `web/src/lib/setup/migrations.ts`.
- [ ] No API keys, personal resume data, or `.env` files are committed.
- [ ] Screenshots or brief test notes are included for UI changes.
