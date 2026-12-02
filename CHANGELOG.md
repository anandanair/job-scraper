# Changelog

All notable changes to **JobTrack** are documented in this file.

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
