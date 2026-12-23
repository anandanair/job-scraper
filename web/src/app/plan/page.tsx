import type { Metadata } from "next";
import PlanScreen from "@/components/plan/PlanScreen";
import { getPlanView, type PlanView } from "@/lib/plan/service";
import { emptyPlan } from "@/lib/plan/types";
import { getAppSettings } from "@/lib/supabase/queries";
import { createSupabaseStaticClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Search plan · Shortlisted" };

export default async function PlanPage() {
  const unavailable: PlanView = { status: "error", plan: emptyPlan(), version: null, changes: [], resumeChanged: false, history: [], saved: false };
  const [view, settings] = await Promise.all([
    getPlanView(createSupabaseStaticClient()).catch((err) => {
      console.error("[Plan] Couldn't load the plan page:", err);
      return unavailable;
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
