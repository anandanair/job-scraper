import { Suspense } from "react";
import TailoredResumeStudio from "@/components/jobs/TailoredResumeStudio";
import {
  getCustomizedResumeById,
  getActiveResumeStyle,
  getAllResumeStyles,
  getJobById,
  getUserProfileByEmail,
} from "@/lib/supabase/queries";
import { DEFAULT_THEME_CONFIG } from "@/lib/resume-presets";
import { notFound } from "next/navigation";
import { buildResumePdfFilename } from "@/lib/daily-sprint";

type Params = {
  params: Promise<{ job_id: string; id: string }>;
};

export const dynamic = "force-dynamic";

export default async function ResumeView({ params }: Params) {
  const { job_id, id } = await params;

  try {
    const [resume_data, activeStyle, allPresets, job, baseResume] =
      await Promise.all([
        getCustomizedResumeById(id),
        getActiveResumeStyle(),
        getAllResumeStyles(),
        getJobById(job_id),
        getUserProfileByEmail(),
      ]);

    if (!resume_data) return notFound();

    const themeConfig =
      resume_data.theme_config || activeStyle || DEFAULT_THEME_CONFIG;

    // Same name as downloads from the home page and the Jobs page: Name_Company_Job_Title.pdf
    const downloadFileName = buildResumePdfFilename(
      resume_data.name || baseResume?.name,
      job?.company,
      job?.job_title
    );

    return (
      <Suspense fallback={null}>
        <TailoredResumeStudio
          jobId={job_id}
          resumeId={id}
          initialResume={resume_data}
          initialThemeConfig={themeConfig}
          savedPresets={allPresets}
          fileName={downloadFileName}
          initialJob={job}
          masterResume={baseResume}
        />
      </Suspense>
    );
  } catch (error) {
    console.error("Error getting customized resume:", error);
  }

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="text-center">
        <h1 className="text-xl font-bold text-danger">Error Loading Resume</h1>
        <p className="text-muted-foreground">Please try again later.</p>
      </div>
    </div>
  );
}
