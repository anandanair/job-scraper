/** Jobs the user put in Maybe. Mirrored in supabase_setup/init.sql. */
export const MAYBE_SINCE_SQL = `ALTER TABLE "public"."jobs" ADD COLUMN IF NOT EXISTS "maybe_since" timestamp with time zone;
COMMENT ON COLUMN "public"."jobs"."maybe_since" IS 'When the user put the job in Maybe. Empty when a visit put it there. Only the user moves it after that.';`;
