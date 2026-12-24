import { headers } from "next/headers";
import { isPhoneRequest } from "@/lib/phone-access/secret";
import {
  getUserProfileByEmail,
  getActiveResumeStyle,
  getAllResumeStyles,
} from "@/lib/supabase/queries";
import ResumeStudioClient from "@/components/resume-studio/ResumeStudioClient";

export const dynamic = "force-dynamic";

interface ResumeStudioPageProps {
  searchParams?: Promise<{ tab?: string }>;
}

export default async function ResumeStudioPage({
  searchParams,
}: ResumeStudioPageProps) {
  const [baseResume, activeStyle, allPresets, resolvedSearchParams] =
    await Promise.all([
      getUserProfileByEmail(),
      getActiveResumeStyle(),
      getAllResumeStyles(),
      searchParams ? searchParams : Promise.resolve({ tab: undefined }),
    ]);

  const onPhone = isPhoneRequest(await headers());

  const defaultTab =
    resolvedSearchParams?.tab === "style" ? "style" : "content";

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1720px] flex-col px-1 sm:px-3">
      <ResumeStudioClient
        initialBaseResume={baseResume}
        initialThemeConfig={activeStyle}
        initialSavedSettings={allPresets}
        defaultTab={defaultTab}
        canUpload={!onPhone}
      />
    </div>
  );
}
