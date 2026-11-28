import { CompanyDossier, CompanyProfile } from "@/types";
import { callLLM } from "@/lib/llm";

function extractJsonObject(text: string): any {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  const candidate = fenced ? fenced[1].trim() : text.trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(text.slice(start, end + 1));
    }
    throw new Error("Invalid JSON from dossier LLM");
  }
}

/**
 * Synthesizes verified Stage 1 + Stage 2 company evidence into a structured CompanyDossier.
 */
export async function synthesizeCompanyDossier(
  profile: CompanyProfile,
  location?: string
): Promise<CompanyDossier | null> {
  const pulse = profile.pulse_data;
  const hiring = profile.hiring_snapshot;

  const hasEvidence =
    Boolean(profile.glassdoor_rating) ||
    (profile.source_snippets?.length ?? 0) > 0 ||
    (pulse?.news?.length ?? 0) > 0 ||
    (pulse?.hn_stories?.length ?? 0) > 0 ||
    (pulse?.reddit_threads?.length ?? 0) > 0 ||
    Boolean(pulse?.github_activity) ||
    Boolean(hiring && hiring.total_open_roles > 0);

  if (!hasEvidence) {
    return null;
  }

  const evidenceLines: string[] = [
    `Company: ${profile.company_name}`,
    profile.domain ? `Verified Domain: ${profile.domain}` : "",
    profile.ticker ? `Ticker: ${profile.ticker}` : "",
    profile.industry ? `Industry: ${profile.industry}` : "",
    profile.headquarters ? `Headquarters: ${profile.headquarters}` : "",
    location ? `Job Location Context: ${location}` : "",
    profile.glassdoor_rating
      ? `Glassdoor/Public Rating: ${profile.glassdoor_rating}/5.0 (${profile.glassdoor_reviews_count ?? "unknown"} reviews)`
      : "",
  ].filter(Boolean);

  if (profile.source_snippets?.length) {
    evidenceLines.push(
      "\nEMPLOYEE REVIEWS / WEB SNIPPETS:\n" +
        profile.source_snippets
          .slice(0, 6)
          .map((s, i) => `[R${i + 1}] ${s.title} (${s.link}): ${s.snippet}`)
          .join("\n")
    );
  }

  if (pulse?.news?.length) {
    evidenceLines.push(
      "\nLAST 30 DAYS NEWS:\n" +
        pulse.news
          .slice(0, 5)
          .map((n, i) => `[N${i + 1}] (${n.published_at || "recent"}) ${n.title}: ${n.snippet}`)
          .join("\n")
    );
  }

  if (pulse?.hn_stories?.length) {
    evidenceLines.push(
      "\nHACKER NEWS DISCUSSIONS:\n" +
        pulse.hn_stories
          .slice(0, 5)
          .map((h, i) => {
            const comment = h.top_comment ? ` | Top comment (${h.top_comment.author}): "${h.top_comment.text}"` : "";
            return `[HN${i + 1}] (${h.published_at || "recent"}, ${h.points ?? 0} pts) ${h.title}: ${h.snippet}${comment}`;
          })
          .join("\n")
    );
  }

  if (pulse?.reddit_threads?.length) {
    evidenceLines.push(
      "\nVALIDATED REDDIT THREADS:\n" +
        pulse.reddit_threads
          .slice(0, 4)
          .map((r, i) => {
            const comment = r.top_comment ? ` | Top comment (${r.top_comment.author}): "${r.top_comment.text}"` : "";
            return `[RD${i + 1}] (r/${r.subreddit || "reddit"}, ${r.points ?? 0} upvotes) ${r.title}: ${r.snippet}${comment}`;
          })
          .join("\n")
    );
  }

  if (pulse?.github_activity) {
    const gh = pulse.github_activity;
    evidenceLines.push(
      `\nGITHUB ACTIVITY (org: ${gh.org}):\n` +
        gh.top_repos.map((r) => `- ${r.name} (${r.stars}★, ${r.language || "unknown"}): ${r.description || ""}`).join("\n") +
        (gh.recent_releases.length
          ? "\nRecent releases: " + gh.recent_releases.map((rel) => `${rel.repo}@${rel.tag} (${rel.published_at || ""})`).join(", ")
          : "")
    );
  }

  if (hiring && hiring.total_open_roles > 0) {
    evidenceLines.push(
      `\nHIRING SIGNALS (${hiring.provider || "ATS"}): ${hiring.total_open_roles} open roles. ` +
        `Top departments: ${hiring.top_departments.map((d) => `${d.name} (${d.count})`).join(", ")}. ` +
        (hiring.notable_roles.length
          ? `Notable roles: ${hiring.notable_roles.map((r) => r.title).join("; ")}`
          : "")
    );
  }

  const prompt = `You are a sharp career intelligence analyst preparing a truthful, evidence-grounded brief on ${profile.company_name}.

STRICT GROUNDING RULES:
1. Base every single point ONLY on the retrieved evidence below. Never invent facts from general memory if they conflict or are unsupported.
2. DISAMBIGUATION CHECK: If any item below appears to be about a *different* company with a similar name (wrong domain, wrong industry, wrong country/context), IGNORE that item completely.
3. If evidence for a field (e.g. recent_30d_events or red_flags) is absent, return an empty array [] rather than guessing.
4. Keep bullets crisp, actionable, and candid for a job candidate deciding whether to apply or preparing for an interview.

<retrieved_evidence>
${evidenceLines.join("\n")}
</retrieved_evidence>

Return strictly valid JSON with this exact schema:
{
  "overview": "<2-3 sentence grounded snapshot of the company, scale, and current momentum>",
  "recent_30d_events": ["<up to 4 specific launches, news, layoffs, funding, or engineering events from the last 30 days>"],
  "culture_pros": ["<up to 3 verified positive themes from employee reviews / community>"],
  "culture_cons": ["<up to 3 verified drawbacks / friction points from reviews / community>"],
  "engineering_reality": "<1-2 sentence read on engineering culture, open source, or tech stack if evidenced, else null>",
  "red_flags": ["<verified layoff, hiring freeze, burnout, or low-rating warnings, else []>"],
  "interview_angles": ["<2-3 specific smart questions or topics the candidate can bring up in interviews based on recent news/hiring>"],
  "outreach_hooks": ["<2 concrete hooks for cold outreach / cover letters referencing real recent initiatives>"]
}`;

  try {
    const raw = await callLLM({ prompt, temperature: 0.2, jsonMode: true });
    const parsed = extractJsonObject(raw);
    return {
      overview: typeof parsed.overview === "string" ? parsed.overview.trim() : "",
      recent_30d_events: Array.isArray(parsed.recent_30d_events) ? parsed.recent_30d_events.map(String).slice(0, 4) : [],
      culture_pros: Array.isArray(parsed.culture_pros) ? parsed.culture_pros.map(String).slice(0, 3) : [],
      culture_cons: Array.isArray(parsed.culture_cons) ? parsed.culture_cons.map(String).slice(0, 3) : [],
      engineering_reality: typeof parsed.engineering_reality === "string" ? parsed.engineering_reality.trim() || null : null,
      red_flags: Array.isArray(parsed.red_flags) ? parsed.red_flags.map(String).slice(0, 4) : [],
      interview_angles: Array.isArray(parsed.interview_angles) ? parsed.interview_angles.map(String).slice(0, 3) : [],
      outreach_hooks: Array.isArray(parsed.outreach_hooks) ? parsed.outreach_hooks.map(String).slice(0, 2) : [],
      generated_at: new Date().toISOString(),
    };
  } catch (err: any) {
    console.warn(`[CompanyIntel] Dossier synthesis skipped for "${profile.company_name}":`, err?.message || err);
    return null;
  }
}
