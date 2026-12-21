import { readTextCapped, safeFetch } from "@/lib/net/safe-fetch";
import { CompanyGitHubActivity } from "@/types";
import { EntityContext, extractDomainHost } from "../validators";

const GH_HEADERS = {
  Accept: "application/vnd.github+json",
  "User-Agent": "Shortlisted/2.0 (Company Intelligence)",
};

const IGNORED_GH_ORGS = new Set([
  "sponsors",
  "topics",
  "features",
  "enterprise",
  "login",
  "signup",
  "pricing",
  "about",
  "marketplace",
  "explore",
  "collections",
]);

/**
 * Discovers a verified GitHub organization from the company's official website homepage,
 * then fetches its top active repos and recent releases.
 */
export async function fetchCompanyGitHubActivity(
  ctx: EntityContext
): Promise<CompanyGitHubActivity | null> {
  const domain = extractDomainHost(ctx.domain);
  if (!domain) return null;

  let org: string | null = null;

  try {
    // Domain may come from a scraped application URL: guard against SSRF.
    const homeRes = await safeFetch(`https://${domain}`, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; Shortlisted/2.0)" },
      timeoutMs: 4500,
    });
    if (homeRes.ok) {
      const html = await readTextCapped(homeRes, 2 * 1024 * 1024);
      const matches = html.matchAll(/https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_-]{2,40})(?:\/|["'\s<])/gi);
      for (const m of matches) {
        const candidate = (m[1] || "").toLowerCase();
        if (candidate && !IGNORED_GH_ORGS.has(candidate)) {
          org = m[1];
          break;
        }
      }
    }
  } catch {
    return null;
  }

  if (!org) return null;

  try {
    const reposRes = await fetch(
      `https://api.github.com/orgs/${encodeURIComponent(org)}/repos?sort=pushed&direction=desc&per_page=5`,
      { headers: GH_HEADERS, signal: AbortSignal.timeout(5000) }
    );
    if (!reposRes.ok) return null;
    const reposRaw = await reposRes.json();
    if (!Array.isArray(reposRaw) || reposRaw.length === 0) return null;

    const topRepos = reposRaw
      .filter((r: any) => !r.fork && !r.archived)
      .sort((a: any, b: any) => (b.stargazers_count || 0) - (a.stargazers_count || 0))
      .slice(0, 4)
      .map((r: any) => ({
        name: String(r.name),
        description: r.description ? String(r.description).slice(0, 140) : null,
        stars: Number(r.stargazers_count || 0),
        language: r.language ? String(r.language) : null,
        url: String(r.html_url),
        pushed_at: r.pushed_at ? String(r.pushed_at).slice(0, 10) : null,
      }));

    if (topRepos.length === 0) return null;

    const recentReleases: CompanyGitHubActivity["recent_releases"] = [];
    // Check recent releases for the top 2 repos
    await Promise.all(
      topRepos.slice(0, 2).map(async (repo) => {
        try {
          const relRes = await fetch(
            `https://api.github.com/repos/${encodeURIComponent(org!)}/${encodeURIComponent(repo.name)}/releases?per_page=2`,
            { headers: GH_HEADERS, signal: AbortSignal.timeout(4000) }
          );
          if (!relRes.ok) return;
          const rels = await relRes.json();
          if (!Array.isArray(rels)) return;
          for (const rel of rels.slice(0, 2)) {
            if (!rel.tag_name) continue;
            recentReleases.push({
              repo: repo.name,
              tag: String(rel.tag_name),
              name: rel.name ? String(rel.name).slice(0, 80) : null,
              published_at: rel.published_at ? String(rel.published_at).slice(0, 10) : null,
              url: String(rel.html_url),
            });
          }
        } catch {
          // non-fatal
        }
      })
    );

    return {
      org,
      org_url: `https://github.com/${org}`,
      top_repos: topRepos,
      recent_releases: recentReleases.slice(0, 4),
    };
  } catch {
    return null;
  }
}
