import { cleanCompanyName, extractDomainHost } from "./validators";

export interface ResolvedCompanyEntity {
  cleanName: string;
  aliases: string[];
  domain: string | null;
  ticker: string | null;
  industry: string | null;
  headquarters: string | null;
  atsProvider: "greenhouse" | "lever" | "ashby" | "workable" | "smartrecruiters" | "workday" | null;
  atsSlug: string | null;
  confidence: "wikidata" | "job_url" | "web_only";
}

const WIKIDATA_API = "https://www.wikidata.org/w/api.php";

// Business / enterprise / company / public company / corporation / software company / statutory board
const BUSINESS_CLASSES = new Set([
  "Q4830453",  // business
  "Q6881511",  // enterprise
  "Q783794",   // company
  "Q891723",   // public company
  "Q167037",   // corporation
  "Q7397",     // software (sometimes P31 on product companies)
  "Q2085381",  // publisher
  "Q1058914",  // software company
  "Q134161",   // joint-stock company
  "Q327333",   // government agency
]);

const AGGREGATOR_HOSTS = new Set([
  "linkedin.com",
  "mycareersfuture.gov.sg",
  "indeed.com",
  "glassdoor.com",
  "glassdoor.sg",
  "jobstreet.com",
  "jobstreet.com.sg",
  "remoteok.com",
  "wellfound.com",
  "angel.co",
  "ziprecruiter.com",
  "monster.com",
  "builtin.com",
]);

export function parseJobUrlHints(applicationUrl?: string | null): {
  domain: string | null;
  atsProvider: ResolvedCompanyEntity["atsProvider"];
  atsSlug: string | null;
} {
  if (!applicationUrl) return { domain: null, atsProvider: null, atsSlug: null };
  try {
    const parsed = new URL(applicationUrl);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    const parts = parsed.pathname.split("/").filter(Boolean);

    if (host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io") {
      return { domain: null, atsProvider: "greenhouse", atsSlug: parts[0] || null };
    }
    if (host === "jobs.lever.co") {
      return { domain: null, atsProvider: "lever", atsSlug: parts[0] || null };
    }
    if (host === "jobs.ashbyhq.com") {
      return { domain: null, atsProvider: "ashby", atsSlug: parts[0] || null };
    }
    if (host === "apply.workable.com") {
      return { domain: null, atsProvider: "workable", atsSlug: parts[0] || null };
    }
    if (host === "jobs.smartrecruiters.com") {
      return { domain: null, atsProvider: "smartrecruiters", atsSlug: parts[0] || null };
    }
    if (host.includes("myworkdayjobs.com")) {
      return { domain: null, atsProvider: "workday", atsSlug: host.split(".")[0] || null };
    }

    const isAggregator = Array.from(AGGREGATOR_HOSTS).some(
      (agg) => host === agg || host.endsWith(`.${agg}`)
    );
    if (!isAggregator) {
      // Strip common career subdomains (careers.stripe.com -> stripe.com)
      const stripped = host.replace(/^(careers|jobs|apply|talent|join)\./i, "");
      return { domain: stripped, atsProvider: null, atsSlug: null };
    }
  } catch {
    // ignore malformed URL
  }
  return { domain: null, atsProvider: null, atsSlug: null };
}

function getClaimEntityIds(entity: any, prop: string): string[] {
  const claims = entity?.claims?.[prop];
  if (!Array.isArray(claims)) return [];
  return claims
    .filter((c: any) => !c?.qualifiers?.P582) // skip ended claims
    .map((c: any) => c?.mainsnak?.datavalue?.value?.id)
    .filter((id: unknown): id is string => typeof id === "string");
}

function getClaimStrings(entity: any, prop: string): string[] {
  const claims = entity?.claims?.[prop];
  if (!Array.isArray(claims)) return [];
  const preferred = claims.filter((c: any) => c?.rank === "preferred" && !c?.qualifiers?.P582);
  const pool = preferred.length > 0 ? preferred : claims.filter((c: any) => !c?.qualifiers?.P582);
  return pool
    .map((c: any) => {
      const val = c?.mainsnak?.datavalue?.value;
      if (typeof val === "string") return val;
      if (val && typeof val.text === "string") return val.text;
      return null;
    })
    .filter((v: unknown): v is string => typeof v === "string" && v.trim().length > 0);
}

async function fetchWikidataLabels(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const unique = Array.from(new Set(ids)).slice(0, 15);
  const url = `${WIKIDATA_API}?action=wbgetentities&ids=${encodeURIComponent(unique.join("|"))}&props=labels&languages=en&format=json`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Shortlisted/2.0 (Company Intelligence)" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return {};
    const data = await res.json();
    const out: Record<string, string> = {};
    for (const [id, ent] of Object.entries<any>(data?.entities || {})) {
      const label = ent?.labels?.en?.value;
      if (typeof label === "string") out[id] = label;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Resolves a company via job URL hints and conservative Wikidata entity lookup.
 */
export async function resolveCompanyEntity(
  rawCompanyName: string,
  applicationUrl?: string | null
): Promise<ResolvedCompanyEntity> {
  const cleanName = cleanCompanyName(rawCompanyName);
  const urlHints = parseJobUrlHints(applicationUrl);

  const base: ResolvedCompanyEntity = {
    cleanName,
    aliases: [],
    domain: urlHints.domain,
    ticker: null,
    industry: null,
    headquarters: null,
    atsProvider: urlHints.atsProvider,
    atsSlug: urlHints.atsSlug,
    confidence: urlHints.domain ? "job_url" : "web_only",
  };

  if (!cleanName || cleanName.length < 2) {
    return base;
  }

  try {
    const searchUrl = `${WIKIDATA_API}?action=wbsearchentities&search=${encodeURIComponent(cleanName)}&language=en&limit=5&format=json`;
    const searchRes = await fetch(searchUrl, {
      headers: { "User-Agent": "Shortlisted/2.0 (Company Intelligence)" },
      signal: AbortSignal.timeout(4000),
    });
    if (!searchRes.ok) return base;

    const searchData = await searchRes.json();
    const candidates: any[] = Array.isArray(searchData?.search) ? searchData.search : [];
    if (candidates.length === 0) return base;

    const ids = candidates.map((c) => c.id).filter(Boolean).slice(0, 5);
    const entitiesUrl = `${WIKIDATA_API}?action=wbgetentities&ids=${encodeURIComponent(ids.join("|"))}&props=labels|aliases|claims&languages=en&format=json`;
    const entRes = await fetch(entitiesUrl, {
      headers: { "User-Agent": "Shortlisted/2.0 (Company Intelligence)" },
      signal: AbortSignal.timeout(4000),
    });
    if (!entRes.ok) return base;

    const entData = await entRes.json();
    const entities = entData?.entities || {};

    const cleanLower = cleanName.toLowerCase();
    let matchedEntity: any = null;

    for (const id of ids) {
      const ent = entities[id];
      if (!ent) continue;

      const p31 = getClaimEntityIds(ent, "P31");
      const isBusiness = p31.some((cls) => BUSINESS_CLASSES.has(cls));
      const isHuman = p31.includes("Q5");
      if (!isBusiness || isHuman) continue;

      const label = (ent?.labels?.en?.value || "").toLowerCase();
      const aliases: string[] = (ent?.aliases?.en || []).map((a: any) => (a?.value || "").toLowerCase());
      const officialNames = getClaimStrings(ent, "P1448").map((s) => s.toLowerCase());
      const websites = getClaimStrings(ent, "P856").map((s) => extractDomainHost(s)).filter(Boolean);

      // If we already have a domain from the job URL, prefer the entity that owns that domain
      if (urlHints.domain && websites.includes(urlHints.domain)) {
        matchedEntity = ent;
        break;
      }

      // Exact label or alias match
      if (
        label === cleanLower ||
        aliases.includes(cleanLower) ||
        officialNames.includes(cleanLower) ||
        label.startsWith(`${cleanLower} `)
      ) {
        matchedEntity = ent;
        break;
      }
    }

    if (!matchedEntity) return base;

    const websites = getClaimStrings(matchedEntity, "P856");
    const resolvedDomain = base.domain || extractDomainHost(websites[0]) || null;

    // Extract ticker: prefer P249 directly or inside P414 stock exchange qualifiers
    let ticker: string | null = null;
    const directTickers = getClaimStrings(matchedEntity, "P249");
    if (directTickers.length === 1) {
      ticker = directTickers[0];
    } else {
      const exchangeClaims = matchedEntity?.claims?.P414;
      if (Array.isArray(exchangeClaims)) {
        const activeExchanges = exchangeClaims.filter((c: any) => !c?.qualifiers?.P582);
        const preferredEx = activeExchanges.find((c: any) => c?.rank === "preferred") || (activeExchanges.length === 1 ? activeExchanges[0] : null);
        const qTicker = preferredEx?.qualifiers?.P249?.[0]?.datavalue?.value;
        if (typeof qTicker === "string" && qTicker.trim()) {
          ticker = qTicker.trim();
        }
      }
    }

    const industryIds = getClaimEntityIds(matchedEntity, "P452");
    const hqIds = getClaimEntityIds(matchedEntity, "P159");
    const subIds = getClaimEntityIds(matchedEntity, "P355").slice(0, 5);
    const labelMap = await fetchWikidataLabels([...industryIds.slice(0, 2), ...hqIds.slice(0, 1), ...subIds]);

    const industry = industryIds.length > 0 ? labelMap[industryIds[0]] || null : null;
    const headquarters = hqIds.length > 0 ? labelMap[hqIds[0]] || null : null;
    const subNames = subIds.map((id) => labelMap[id]).filter(Boolean);
    const officialNames = getClaimStrings(matchedEntity, "P1448").slice(0, 3);

    return {
      ...base,
      aliases: Array.from(new Set([...officialNames, ...subNames])).filter(
        (a) => a.toLowerCase() !== cleanLower && a.length >= 3
      ),
      domain: resolvedDomain,
      ticker,
      industry,
      headquarters,
      confidence: "wikidata",
    };
  } catch {
    return base;
  }
}
