import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export async function ensureSetupCompleted(
  setupCompletedFromDb?: boolean | null,
): Promise<void> {
  const hasSupabase = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
  );

  if (!hasSupabase) {
    redirect("/setup");
  }

  if (setupCompletedFromDb === true) {
    return;
  }

  const cookieStore = await cookies();
  const hasSetupCookie =
    cookieStore.get("jobtrack_setup_complete")?.value === "true";

  if (!hasSetupCookie) {
    redirect("/setup");
  }
}
