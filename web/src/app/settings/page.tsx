import { Suspense } from "react";
import { getAppSettings } from "@/lib/supabase/queries";
import SettingsClient from "@/components/settings/SettingsClient";
import { redactAppSettings } from "@/lib/security/settings-secrets";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [initialSettings, params] = await Promise.all([
    getAppSettings(),
    searchParams,
  ]);
  const rawTab = params?.tab;
  const initialTab = typeof rawTab === "string" ? rawTab : undefined;

  return (
    <div className="mx-auto max-w-7xl px-4 py-2 sm:py-3 md:flex md:h-full md:flex-col md:overflow-hidden">
      <Suspense fallback={null}>
        <SettingsClient
          initialSettings={redactAppSettings(initialSettings)}
          initialTab={initialTab}
        />
      </Suspense>
    </div>
  );
}
