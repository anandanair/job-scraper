import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAppSettings } from "@/lib/supabase/queries";
import SettingsClient from "@/components/settings/SettingsClient";
import { PLAN_TABS } from "@/lib/settings-tabs";
import { getPlanView } from "@/lib/plan/service";
import { emptyPlan } from "@/lib/plan/types";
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
  if (typeof rawTab === "string" && PLAN_TABS.includes(rawTab)) redirect("/plan");
  const [initialSettings, plan] = await Promise.all([
    getAppSettings(),
    // Only used for the cost estimate, so Settings opens without it too.
    getPlanView(createSupabaseStaticClient()).then((v) => v.plan).catch(() => emptyPlan()),
  ]);
  const initialTab = typeof rawTab === "string" ? rawTab : undefined;

  return (
    <div className="mx-auto max-w-7xl px-4 py-2 sm:py-3 md:flex md:h-full md:flex-col md:overflow-hidden">
      <Suspense fallback={null}>
        <SettingsClient
          initialSettings={redactAppSettings(initialSettings)}
          initialTab={initialTab}
          planUsage={planUsage(plan)}
        />
      </Suspense>
    </div>
  );
}
