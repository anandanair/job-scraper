import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/utils/supabase/server";
import { hasSetupCookie } from "@/lib/setup/setup-cookie";

export async function ensureSetupCompleted(
  setupCompletedFromDb?: boolean | null,
): Promise<void> {
  // Disk-aware: packaged builds keep credentials in the App Data .env.local,
  // which is never loaded into process.env.
  if (!isSupabaseConfigured()) {
    redirect("/setup");
  }

  if (setupCompletedFromDb === true) {
    return;
  }

  const cookieStore = await cookies();
  if (!hasSetupCookie(cookieStore)) {
    redirect("/setup");
  }
}
