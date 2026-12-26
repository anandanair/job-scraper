/** What a visit needs on top of the queue. Mirrored in supabase_setup/init.sql. */
export const QUEUE_VISITS_SQL = `ALTER TABLE "public"."job_queue" ADD COLUMN IF NOT EXISTS "place_fit" real;
ALTER TABLE "public"."job_queue" ADD COLUMN IF NOT EXISTS "answers" jsonb;
ALTER TABLE "public"."job_queue" ADD COLUMN IF NOT EXISTS "random_pick" boolean DEFAULT false NOT NULL;
COMMENT ON COLUMN "public"."job_queue"."place_fit" IS 'How likely the person can take a job in this place, 0 to 1. Clearly wrong places are never opened.';
COMMENT ON COLUMN "public"."job_queue"."answers" IS 'The sorter''s answers about the post, so the score can be worked out again without asking.';
COMMENT ON COLUMN "public"."job_queue"."random_pick" IS 'Read although its title ranked low, to see how many good jobs the title order misses.';

ALTER TABLE "public"."scraper_cooldowns" ADD COLUMN IF NOT EXISTS "read_limit" smallint;
ALTER TABLE "public"."scraper_cooldowns" ADD COLUMN IF NOT EXISTS "limit_day" date;
ALTER TABLE "public"."scraper_cooldowns" ADD COLUMN IF NOT EXISTS "pushed_back" boolean DEFAULT false NOT NULL;
COMMENT ON COLUMN "public"."scraper_cooldowns"."read_limit" IS 'Job pages that may be opened on limit_day. Halved the day after the site pushed back, then raised step by step.';`;
