import type { CustomSection, Experience, Job, Project, Resume } from "@/types";

/** Keywords the job cares about: matched skills, gaps and the AI's bridge keywords. */
export function jobKeywords(job: Job | null | undefined, resume: Resume): string[] {
  const seen = new Map<string, string>();
  for (const kw of [
    ...(job?.score_breakdown?.matched_skills || []),
    ...(job?.score_breakdown?.skill_gaps || []),
    ...(resume.curation_plan?.verified_bridge_keywords || []),
  ]) {
    const clean = kw?.trim();
    if (clean && !seen.has(clean.toLowerCase())) seen.set(clean.toLowerCase(), clean);
  }
  return [...seen.values()];
}

/** Text that ends up in the PDF (hidden items excluded), lower-cased for matching. */
function resumeCorpus(resume: Resume): string {
  return JSON.stringify({
    summary: resume.summary,
    skills: resume.skills,
    experience: (resume.experience || []).filter((e) => !e?.hidden),
    projects: (resume.projects || []).filter((p) => !p?.hidden),
    certifications: (resume.certifications || []).filter((c) => !c?.hidden),
    custom_sections: resume.custom_sections || [],
  }).toLowerCase();
}

export function keywordCoverage(resume: Resume, keywords: string[]) {
  const corpus = resumeCorpus(resume);
  const included: string[] = [];
  const missing: string[] = [];
  for (const kw of keywords) (corpus.includes(kw.toLowerCase()) ? included : missing).push(kw);
  return { included, missing };
}

const expKey = (e: Pick<Experience, "company" | "job_title">) =>
  `${(e.company || "").trim().toLowerCase()}::${(e.job_title || "").trim().toLowerCase()}`;

/** Roles, projects and custom sections on the main resume that this draft left out. */
export function leftOutFromMaster(
  draft: Resume,
  master: Resume | null | undefined,
): { experience: Experience[]; projects: Project[]; custom: CustomSection[] } {
  if (!master) return { experience: [], projects: [], custom: [] };
  const exp = new Set((draft.experience || []).map(expKey));
  const proj = new Set((draft.projects || []).map((p) => (p.name || "").trim().toLowerCase()));
  const custom = new Set((draft.custom_sections || []).map((c) => c.id));
  return {
    experience: (master.experience || []).filter((e) => !exp.has(expKey(e))),
    projects: (master.projects || []).filter((p) => !proj.has((p.name || "").trim().toLowerCase())),
    custom: (master.custom_sections || []).filter((c) => !custom.has(c.id)),
  };
}

/** Page count to aim for, from the tailoring length setting. */
export function targetPagesFor(length: string | null | undefined): number {
  return length === "1_page" ? 1 : 2;
}
