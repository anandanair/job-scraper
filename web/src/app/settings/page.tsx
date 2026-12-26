import { Suspense } from "react";
import { getAppSettings } from "@/lib/supabase/queries";
import SettingsClient from "@/components/settings/SettingsClient";
import { getPlanView, unavailablePlanView } from "@/lib/plan/service";
import { planUsage } from "@/lib/plan/usage";
import { createSupabaseStaticClient } from "@/utils/supabase/server";
import { redactAppSettings } from "@/lib/security/settings-secrets";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const rawTab = (await searchParams)?.tab;
  const [initialSettings, planView] = await Promise.all([
    getAppSettings(),
    // The rest of Settings opens without the plan too.
    getPlanView(createSupabaseStaticClient()).catch((err) => {
      console.error("[Plan] Couldn't load the plan for Settings:", err);
      return unavailablePlanView();
    }),
  ]);
  const initialTab = typeof rawTab === "string" ? rawTab : undefined;

  return (
    <div className="mx-auto max-w-7xl px-4 py-2 sm:py-3 md:flex md:h-full md:flex-col md:overflow-hidden">
      <Suspense fallback={null}>
        <SettingsClient
          initialSettings={redactAppSettings(initialSettings)}
          initialTab={initialTab}
          planUsage={planUsage(planView.plan)}
          planView={planView}
        />
      </Suspense>
    </div>
  );
}
