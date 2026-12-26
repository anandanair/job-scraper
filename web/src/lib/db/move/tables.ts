/**
 * The tables a move between Supabase and the local database copies, in foreign-key order
 * (parents first). Emptying a destination walks the list backwards.
 *
 * Every public table must be here except EXCLUDED_FROM_MOVE; tables.test.ts checks this
 * against the real schema, so a new table can't be left behind by a move.
 */
export interface MoveTable {
  table: string;
  /** Single-column primary key: used to page rows in a stable order and to delete them all. */
  pk: string;
}

export const MOVE_TABLES: readonly MoveTable[] = [
  { table: "app_settings", pk: "id" },
  { table: "base_resume", pk: "id" },
  { table: "resume_style_settings", pk: "id" },
  { table: "linkedin_geo_locations", pk: "id" },
  { table: "customized_resumes", pk: "id" },
  { table: "jobs", pk: "job_id" }, // → customized_resumes
  { table: "answer_library", pk: "id" }, // → jobs
  { table: "cover_letters", pk: "id" }, // → jobs
  { table: "job_screening_questions", pk: "id" }, // → jobs, answer_library
  { table: "job_interview_prep", pk: "id" }, // → jobs
  { table: "company_profiles", pk: "company_name" },
  { table: "automation_runs", pk: "id" },
  { table: "job_sightings", pk: "id" }, // run_id → automation_runs (no FK)
  { table: "search_stats_daily", pk: "id" },
  { table: "search_plans", pk: "id" },
  { table: "search_term_runs", pk: "id" },
  { table: "plan_interviews", pk: "id" },
  { table: "job_queue", pk: "id" },
];

/**
 * schema_migrations: each side is migrated on its own before the copy.
 * change_log: local-only feed for live updates.
 * scraper_cooldowns: short-lived "LinkedIn paused until" state for the machine that hit the block.
 */
export const EXCLUDED_FROM_MOVE: readonly string[] = ["schema_migrations", "change_log", "scraper_cooldowns"];
