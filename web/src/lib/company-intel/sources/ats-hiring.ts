import { readTextCapped, safeFetch } from "@/lib/net/safe-fetch";
import { HiringSnapshot } from "@/types";
import { EntityContext, extractDomainHost } from "../validators";

type DetectedBoard = {
  provider: "greenhouse" | "lever" | "ashby" | "workable" | "smartrecruiters";
  slug: string;
  boardUrl: string;
};

const SENIOR_NOTABLE_RE = /\b(founding|principal|staff|head of|director|vp\b|lead|architect|ai\b|ml\b|machine learning)\b/i;

function detectBoardFromHtml(html: string): DetectedBoard | null {
  const ghMatch = html.match(/https?:\/\/(?:boards|job-boards)\.greenhouse\.io\/([A-Za-z0-9_-]+)/i);
  if (ghMatch?.[1]) {
    return {
      provider: "greenhouse",
      slug: ghMatch[1],
      boardUrl: `https://boards.greenhouse.io/${ghMatch[1]}`,
    };
  }
  const leverMatch = html.match(/https?:\/\/jobs\.lever\.co\/([A-Za-z0-9_-]+)/i);
  if (leverMatch?.[1]) {
    return {
      provider: "lever",
      slug: leverMatch[1],
      boardUrl: `https://jobs.lever.co/${leverMatch[1]}`,
    };
  }
  const ashbyMatch = html.match(/https?:\/\/jobs\.ashbyhq\.com\/([A-Za-z0-9_-]+)/i);
  if (ashbyMatch?.[1]) {
    return {
      provider: "ashby",
      slug: ashbyMatch[1],
      boardUrl: `https://jobs.ashbyhq.com/${ashbyMatch[1]}`,
    };
  }
  const workableMatch = html.match(/https?:\/\/apply\.workable\.com\/([A-Za-z0-9_-]+)/i);
  if (workableMatch?.[1]) {
    return {
      provider: "workable",
      slug: workableMatch[1],
      boardUrl: `https://apply.workable.com/${workableMatch[1]}`,
    };
  }
  const srMatch = html.match(/https?:\/\/jobs\.smartrecruiters\.com\/([A-Za-z0-9_-]+)/i);
  if (srMatch?.[1]) {
    return {
      provider: "smartrecruiters",
      slug: srMatch[1],
      boardUrl: `https://jobs.smartrecruiters.com/${srMatch[1]}`,
    };
  }
  return null;
}

async function discoverBoardFromDomain(domain: string): Promise<DetectedBoard | null> {
  const candidates = [`https://${domain}/careers`, `https://${domain}/jobs`, `https://${domain}`];
  for (const url of candidates) {
    try {
      // Domain may come from a scraped application URL: guard against SSRF.
      const res = await safeFetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; Shortlisted/2.0)" },
        timeoutMs: 4000,
      });
      if (!res.ok) continue;
      // Check final redirected URL first
      const finalUrl = res.url || "";
      const fromUrl = detectBoardFromHtml(finalUrl);
      if (fromUrl) return fromUrl;

      const html = await readTextCapped(res, 2 * 1024 * 1024);
      const fromHtml = detectBoardFromHtml(html);
      if (fromHtml) return fromHtml;
    } catch {
      // try next candidate
    }
  }
  return null;
}

function summarizeRoles(
  provider: string,
  boardUrl: string,
  roles: Array<{ title: string; department?: string | null; location?: string | null; url?: string | null }>
): HiringSnapshot {
  const deptCounts = new Map<string, number>();
  for (const r of roles) {
    const dept = (r.department || "General").trim() || "General";
    deptCounts.set(dept, (deptCounts.get(dept) || 0) + 1);
  }

  const topDepartments = Array.from(deptCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  const notableRoles = roles
    .filter((r) => SENIOR_NOTABLE_RE.test(r.title))
    .slice(0, 5)
    .map((r) => ({ title: r.title, location: r.location || null, url: r.url || null }));

  return {
    provider,
    board_url: boardUrl,
    total_open_roles: roles.length,
    top_departments: topDepartments,
    notable_roles: notableRoles,
    fetched_at: new Date().toISOString(),
  };
}

/**
 * Stage 2 only: Detects a company's ATS board from job URL or domain and
 * computes a lightweight HiringSnapshot (open roles + expanding departments).
 */
export async function fetchCompanyHiringSnapshot(
  ctx: EntityContext
): Promise<HiringSnapshot | null> {
  let board: DetectedBoard | null = null;

  if (
    ctx.atsSlug &&
    (ctx.atsProvider === "greenhouse" ||
      ctx.atsProvider === "lever" ||
      ctx.atsProvider === "ashby" ||
      ctx.atsProvider === "workable" ||
      ctx.atsProvider === "smartrecruiters")
  ) {
    const provider: DetectedBoard["provider"] = ctx.atsProvider;
    const urlMap: Record<DetectedBoard["provider"], string> = {
      greenhouse: `https://boards.greenhouse.io/${ctx.atsSlug}`,
      lever: `https://jobs.lever.co/${ctx.atsSlug}`,
      ashby: `https://jobs.ashbyhq.com/${ctx.atsSlug}`,
      workable: `https://apply.workable.com/${ctx.atsSlug}`,
      smartrecruiters: `https://jobs.smartrecruiters.com/${ctx.atsSlug}`,
    };
    board = {
      provider,
      slug: ctx.atsSlug,
      boardUrl: urlMap[provider] || "",
    };
  }

  if (!board) {
    const domain = extractDomainHost(ctx.domain);
    if (domain) {
      board = await discoverBoardFromDomain(domain);
    }
  }

  if (!board) return null;

  try {
    if (board.provider === "greenhouse") {
      const res = await fetch(`https://boards-api.greenhouse.io/v1/boards/${board.slug}/jobs`, {
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const jobs: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
      if (jobs.length === 0) return null;
      return summarizeRoles(
        "greenhouse",
        board.boardUrl,
        jobs.map((j) => ({
          title: String(j.title || ""),
          department: j.departments?.[0]?.name || null,
          location: j.location?.name || null,
          url: j.absolute_url || null,
        }))
      );
    }

    if (board.provider === "lever") {
      const res = await fetch(`https://api.lever.co/v0/postings/${board.slug}?mode=json`, {
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return null;
      const jobs = await res.json();
      if (!Array.isArray(jobs) || jobs.length === 0) return null;
      return summarizeRoles(
        "lever",
        board.boardUrl,
        jobs.map((j: any) => ({
          title: String(j.text || ""),
          department: j.categories?.team || j.categories?.department || null,
          location: j.categories?.location || null,
          url: j.hostedUrl || null,
        }))
      );
    }

    if (board.provider === "ashby") {
      const res = await fetch(`https://api.ashbyhq.com/posting-api/job-board/${board.slug}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const jobs: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
      if (jobs.length === 0) return null;
      return summarizeRoles(
        "ashby",
        board.boardUrl,
        jobs.map((j) => ({
          title: String(j.title || ""),
          department: j.department || null,
          location: j.location || (j.isRemote ? "Remote" : null),
          url: j.jobUrl || null,
        }))
      );
    }

    if (board.provider === "smartrecruiters") {
      const res = await fetch(
        `https://api.smartrecruiters.com/v1/companies/${board.slug}/postings?limit=100`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (!res.ok) return null;
      const data = await res.json();
      const jobs: any[] = Array.isArray(data?.content) ? data.content : [];
      if (jobs.length === 0) return null;
      return summarizeRoles(
        "smartrecruiters",
        board.boardUrl,
        jobs.map((j) => ({
          title: String(j.name || ""),
          department: j.department?.label || null,
          location: j.location?.city || j.location?.country || null,
          url: j.id ? `https://jobs.smartrecruiters.com/${board!.slug}/${j.id}` : null,
        }))
      );
    }

    if (board.provider === "workable") {
      const res = await fetch(`https://apply.workable.com/api/v3/accounts/${board.slug}/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: "", location: [], department: [], worktype: [] }),
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const jobs: any[] = Array.isArray(data?.results) ? data.results : [];
      if (jobs.length === 0) return null;
      return summarizeRoles(
        "workable",
        board.boardUrl,
        jobs.map((j) => ({
          title: String(j.title || ""),
          department: Array.isArray(j.department) ? j.department[0] : j.department || null,
          location: j.location?.city || j.location?.country || null,
          url: j.shortcode ? `https://apply.workable.com/${board!.slug}/j/${j.shortcode}/` : null,
        }))
      );
    }
  } catch {
    return null;
  }

  return null;
}
