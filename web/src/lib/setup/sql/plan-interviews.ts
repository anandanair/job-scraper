/**
 * DDL for migration 20261224_01_plan_interviews (mirrored in supabase_setup/init.sql).
 * Idempotent and PGlite-safe: re-running it changes nothing.
 */
export const PLAN_INTERVIEWS_SQL = `-- 1. Interviews that make or change the search plan. Finished ones are kept: they hold the user's own words.
CREATE TABLE IF NOT EXISTS "public"."plan_interviews" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    "kind" text NOT NULL,
    "status" text DEFAULT 'open' NOT NULL,
    "revision" integer DEFAULT 1 NOT NULL,
    "basics" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "turns" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "recap" jsonb,
    "next_step" text DEFAULT 'any' NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "plan_interviews_kind_check" CHECK ("kind" IN ('full', 'change')),
    CONSTRAINT "plan_interviews_status_check" CHECK ("status" IN ('open', 'done', 'dropped'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "plan_interviews_one_open" ON "public"."plan_interviews" ("status") WHERE "status" = 'open';

COMMENT ON TABLE "public"."plan_interviews" IS 'Interviews about the job someone wants: a whole plan (full) or something different in it (change). At most one is open.';
COMMENT ON COLUMN "public"."plan_interviews"."revision" IS 'Grows with every change, so an outdated tab cannot overwrite a newer answer.';
COMMENT ON COLUMN "public"."plan_interviews"."turns" IS 'Questions with their answers, and things the user said by themselves, in order.';
COMMENT ON COLUMN "public"."plan_interviews"."recap" IS 'What the AI understood, waiting for the user to agree.';

ALTER TABLE "public"."plan_interviews" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."plan_interviews" FROM anon, authenticated;
GRANT ALL ON TABLE "public"."plan_interviews" TO "service_role";

-- 2. A draft next to an active plan now holds the whole suggested plan. Early databases kept a list of edits there.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'search_plans' AND column_name = 'changes') THEN
        DELETE FROM "public"."search_plans" WHERE "status" = 'draft' AND "changes" <> '[]'::jsonb;
        ALTER TABLE "public"."search_plans" DROP COLUMN "changes";
    END IF;
END;
$$;`;
