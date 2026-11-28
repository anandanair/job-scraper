import { CompanyCommunityItem } from "@/types";

export interface EntityContext {
  cleanName: string;
  aliases: string[];
  domain?: string | null;
  location?: string | null;
  industry?: string | null;
  jobTitle?: string | null;
  atsProvider?: string | null;
  atsSlug?: string | null;
}

const AMBIGUOUS_SINGLE_WORDS = new Set([
  "grab", "wise", "scale", "linear", "pulse", "toast", "apex", "anchor",
  "spark", "mint", "bolt", "wave", "arc", "core", "edge", "prime", "flux",
  "shift", "relay", "loom", "craft", "notion", "stripe", "block", "square",
  "bench", "carta", "lattice", "spring", "bloom", "clear", "bright", "nova",
  "aura", "echo", "zen", "peak", "base", "link", "loop", "nest", "path",
  "rise", "root", "seed", "step", "sync", "tide", "tree", "true", "turn",
  "vast", "view", "warp", "zero", "leap", "flow", "kite", "beam", "dash",
  "peak", "grid", "axis", "halo", "iron", "clay", "ramp", "rippling", "gusto",
  "monday", "front", "pitch", "merge", "render", "vercel", "modal", "cursor",
  "fly", "retool", "check", "plaid", "chime", "brex", "toast", "clover",
]);

const CAREER_WORK_SUBREDDITS = new Set([
  "cscareerquestions",
  "cscareerquestionssea",
  "experienceddevs",
  "softwareengineering",
  "devops",
  "sysadmin",
  "datascience",
  "machinelearning",
  "webdev",
  "programming",
  "jobs",
  "careerguidance",
  "layoffs",
  "antiwork",
  "techsales",
  "consulting",
  "financialcareers",
  "startups",
  "saas",
  "singapore",
  "asksingapore",
  "sgexams",
  "singaporefi",
  "teamblind",
  "recruitinghell",
  "internships",
  "remotework",
  "overemployed",
]);

const EMPLOYER_WORK_TERMS_RE =
  /\b(working at|work at|worked at|workplace|interview|interviews|interviewing|offer|compensation|total comp|tc\b|salary|salaries|wlb|work[- ]life|culture|layoff|layoffs|laid off|retrench|retrenchment|pip\b|hiring|hired|engineering|developer|swe\b|software engineer|glassdoor|blind|review|reviews|office|management|toxic|burnout|bonus|promotion|intern|internship|recruiter|hr\b|benefits|remote|hybrid|onsite|resign|quit|turnover|restructuring|funding|series [a-f]|valuation|acquired|acquisition|ipo)\b/i;

const CONSUMER_NOISE_RE =
  /\b(driver|drivers|rider|riders|grabfood|food delivery|delivery guy|parcel|package lost|refund|promo code|voucher|coupon|customer service|support ticket|order cancelled|cancel order|fare|tipping|account banned|my order|ride cancelled|booking|checkout|shipping)\b/i;

const STRONG_CORPORATE_OVERRIDE_RE =
  /\b(software engineer|swe\b|engineer|engineering|tech team|interview|salary|total comp|glassdoor|corporate|office|layoff|layoffs|retrench|retrenchment|hiring|recruiter|internship|wlb|work[- ]life|pip\b)\b/i;

const NEWS_BUSINESS_TERMS_RE =
  /\b(layoff|layoffs|laid off|retrench|retrenchment|hiring freeze|restructuring|funding|series [a-f]|valuation|revenue|earnings|acquisition|acquired|merger|ceo\b|cto\b|cfo\b|engineering|office|expansion|product launch|launched|ipo\b|bankruptcy|cut \d+|jobs|workforce|employees|headcount|glassdoor|review)\b/i;

const RISK_SIGNAL_RULES: Array<{ label: string; pattern: RegExp }> = [
  { label: "Layoff / Restructuring Signal", pattern: /\b(layoff|layoffs|laid off|retrench|retrenchment|job cuts|cut \d+%|headcount reduction|restructuring)\b/i },
  { label: "Hiring Freeze Signal", pattern: /\b(hiring freeze|paused hiring|rescinded offer|rescinded offers)\b/i },
  { label: "Toxic Culture / Burnout Chatter", pattern: /\b(toxic|burnout|pip\b|high turnover|unpaid|scam|sweatshop)\b/i },
];

/**
 * Normalizes company names by stripping corporate suffixes, locations, and punctuation
 * so searches and database cache keys match reliably.
 */
export function cleanCompanyName(rawName: string): string {
  if (!rawName) return "";

  let cleaned = rawName
    .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, " ")
    .replace(/\s*[-|–—]\s*.*$/i, " ")
    .replace(
      /\b(pte\.?\s*ltd\.?|private\s+limited|ltd\.?|limited|inc\.?|incorporated|llc|corp\.?|corporation|holdings?|group|co\.?|gmbh|plc|sdn\.?\s*bhd\.?)\b/gi,
      " "
    )
    .replace(/\s+\b(singapore|apac|sg|asia|sea)\b\s*$/gi, " ")
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length < 2) {
    cleaned = rawName.replace(/[^\w\s]/g, " ").trim();
  }

  return cleaned;
}

export function isAmbiguousCompanyName(name: string): boolean {
  const normalized = name.toLowerCase().trim();
  if (!normalized) return true;
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    if (normalized.length <= 5) return true;
    if (AMBIGUOUS_SINGLE_WORDS.has(normalized)) return true;
  }
  return false;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholePhrase(text: string, phrase: string): boolean {
  const clean = phrase.trim();
  if (clean.length < 2) return false;
  const regex = new RegExp(`(?<!\\w)${escapeRegex(clean)}(?!\\w)`, "i");
  return regex.test(text);
}

export function extractDomainHost(urlOrDomain: string | null | undefined): string | null {
  if (!urlOrDomain) return null;
  const raw = urlOrDomain.trim();
  if (!raw) return null;
  try {
    const parsed = raw.includes("://") ? new URL(raw) : new URL(`https://${raw}`);
    return parsed.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return null;
  }
}

function hasContextAnchor(combinedText: string, url: string, ctx: EntityContext): boolean {
  const domain = extractDomainHost(ctx.domain);
  if (domain && (url.toLowerCase().includes(domain) || combinedText.toLowerCase().includes(domain))) {
    return true;
  }
  if (ctx.location) {
    const city = ctx.location.split(",")[0].trim();
    if (city.length >= 3 && containsWholePhrase(combinedText, city)) {
      return true;
    }
  }
  if (ctx.industry && ctx.industry.length >= 3 && containsWholePhrase(combinedText, ctx.industry)) {
    return true;
  }
  return STRONG_CORPORATE_OVERRIDE_RE.test(combinedText) || NEWS_BUSINESS_TERMS_RE.test(combinedText);
}

/**
 * Layer 1: Strict entity match (whole-word/phrase + ambiguity anchor check).
 */
export function matchesEntityStrictly(
  title: string,
  snippet: string,
  url: string,
  ctx: EntityContext
): boolean {
  const combined = `${title} ${snippet}`;
  const urlLower = (url || "").toLowerCase();
  const domain = extractDomainHost(ctx.domain);

  // Domain match in URL or text is highest-confidence anchor
  const domainMatched = Boolean(
    domain && (urlLower.includes(domain) || combined.toLowerCase().includes(domain))
  );

  const candidateNames = [ctx.cleanName, ...(ctx.aliases || [])]
    .map((n) => n.trim())
    .filter((n) => n.length >= 2);

  const nameMatched = candidateNames.some((name) => {
    const slug = name.toLowerCase().replace(/\s+/g, "-");
    const slugMatch =
      name.length >= 4 &&
      new RegExp(`(?<![a-z0-9])${escapeRegex(slug)}(?![a-z0-9])`, "i").test(urlLower);
    return (
      containsWholePhrase(title, name) ||
      containsWholePhrase(snippet, name) ||
      slugMatch
    );
  });

  if (!domainMatched && !nameMatched) {
    return false;
  }

  // Ambiguous names (e.g. "Grab", "Wise", "Linear", "Scale") require either domain match or an explicit context anchor
  if (isAmbiguousCompanyName(ctx.cleanName) && !domainMatched) {
    return hasContextAnchor(combined, url, ctx);
  }

  return true;
}

/**
 * Layer 2-4: Employer / Work / Business validation + Consumer-noise exclusion + Engagement floor.
 */
export function isValidCompanyIntelItem(
  item: {
    source: "reddit" | "hackernews" | "news" | "glassdoor";
    title: string;
    snippet: string;
    url: string;
    subreddit?: string | null;
    points?: number | null;
    commentsCount?: number | null;
  },
  ctx: EntityContext
): boolean {
  const title = item.title || "";
  const snippet = item.snippet || "";
  const url = item.url || "";
  const combined = `${title}\n${snippet}`;

  if (!matchesEntityStrictly(title, snippet, url, ctx)) {
    return false;
  }

  const urlLower = url.toLowerCase();

  if (item.source === "glassdoor") {
    const isReviewHost =
      urlLower.includes("glassdoor.") ||
      urlLower.includes("indeed.") ||
      urlLower.includes("jobstreet.") ||
      urlLower.includes("mycareersfuture.") ||
      urlLower.includes("levels.fyi") ||
      urlLower.includes("teamblind.com") ||
      urlLower.includes("comparably.com") ||
      urlLower.includes("ambitionbox.com");
    if (isReviewHost) return true;
    return EMPLOYER_WORK_TERMS_RE.test(combined);
  }

  if (item.source === "reddit") {
    const sub = (item.subreddit || "").toLowerCase().replace(/^r\//, "");
    const score = item.points ?? 0;
    const comments = item.commentsCount ?? 0;

    // Engagement floor: drop dead/0-engagement posts
    if (score < 3 && comments < 2) {
      return false;
    }

    // Consumer support noise check (e.g., GrabFood/rider/delivery complaints)
    if (CONSUMER_NOISE_RE.test(combined) && !STRONG_CORPORATE_OVERRIDE_RE.test(combined)) {
      return false;
    }

    // Even in career subreddits, require employer/work context in the text
    const inCareerSub = CAREER_WORK_SUBREDDITS.has(sub);
    const hasWorkTerms = EMPLOYER_WORK_TERMS_RE.test(combined);

    if (!hasWorkTerms) {
      return false;
    }

    // If ambiguous name, require either title mention + career sub, or title mention + strong corporate terms
    if (isAmbiguousCompanyName(ctx.cleanName)) {
      const inTitle = containsWholePhrase(title, ctx.cleanName);
      if (!inTitle && !inCareerSub) {
        return false;
      }
    }

    return true;
  }

  if (item.source === "hackernews") {
    const points = item.points ?? 0;
    const comments = item.commentsCount ?? 0;
    if (points < 3 && comments < 2) {
      return false;
    }
    if (CONSUMER_NOISE_RE.test(combined) && !STRONG_CORPORATE_OVERRIDE_RE.test(combined)) {
      return false;
    }
    if (isAmbiguousCompanyName(ctx.cleanName)) {
      const domain = extractDomainHost(ctx.domain);
      const hasDomain = Boolean(
        domain && (urlLower.includes(domain) || combined.toLowerCase().includes(domain))
      );
      const inTitle = containsWholePhrase(title, ctx.cleanName);
      if (!hasDomain && !(inTitle && (STRONG_CORPORATE_OVERRIDE_RE.test(combined) || NEWS_BUSINESS_TERMS_RE.test(combined)))) {
        return false;
      }
    }
    return true;
  }

  if (item.source === "news") {
    if (CONSUMER_NOISE_RE.test(combined) && !STRONG_CORPORATE_OVERRIDE_RE.test(combined)) {
      return false;
    }
    return NEWS_BUSINESS_TERMS_RE.test(combined) || EMPLOYER_WORK_TERMS_RE.test(combined);
  }

  return false;
}

/**
 * Extracts deterministic risk signals from validated 30-day pulse items.
 */
export function extractRiskSignals(items: CompanyCommunityItem[]): string[] {
  const signals = new Set<string>();
  for (const item of items) {
    const text = `${item.title} ${item.snippet}`;
    for (const rule of RISK_SIGNAL_RULES) {
      if (rule.pattern.test(text)) {
        const sourceLabel =
          item.source === "hackernews"
            ? "HN"
            : item.source === "reddit"
              ? `Reddit${item.subreddit ? ` (r/${item.subreddit})` : ""}`
              : "News";
        signals.add(`${rule.label} via ${sourceLabel}: "${item.title.slice(0, 90)}"`);
      }
    }
  }
  return Array.from(signals).slice(0, 5);
}
