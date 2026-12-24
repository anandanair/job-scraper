import type { Metadata } from "next";
import PlanScreen from "@/components/plan/PlanScreen";
import { getPlanView, unavailablePlanView } from "@/lib/plan/service";
import { getAppSettings } from "@/lib/supabase/queries";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Search plan · Shortlisted" };

export default async function PlanPage() {
  const [view, settings] = await Promise.all([
    getPlanView(createSupabaseStaticClient()).catch((err) => {
      console.error("[Plan] Couldn't load the plan page:", err);
      return unavailablePlanView();
    }),
    getAppSettings().catch(() => null),
  ]);
  return (
    <PlanScreen
      initialView={view}
      searchOptions={{
        linkedin_relevance_strictness: settings?.linkedin_relevance_strictness || "balanced",
        linkedin_sort_by: settings?.linkedin_sort_by || "relevance",
      }}
    />
  );
}
