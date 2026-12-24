import type { SearchPlan } from "@/lib/plan/types";
import type { JobLikeCheck } from "@/types";
import { quoteInPosting } from "./limits";

/** The likes as the prompt numbers them: K1, K2... */
export const numberedLikes = (plan: SearchPlan) => plan.likes.map((like, i) => ({ ref: `K${i + 1}`, like }));

/**
 * What the AI found for each like. A yes or no only counts with a line that is really in the
 * posting, or in the company research when there was any. Everything else is "not mentioned",
 * which is neither for nor against the job.
 */
export function checkLikes(plan: SearchPlan, claims: unknown, posting: string, companyFacts = ""): JobLikeCheck[] {
  const claimed = new Map<string, Record<string, unknown>>();
  for (const c of Array.isArray(claims) ? claims : []) {
    if (c && typeof c === "object" && typeof c.id === "string") claimed.set(c.id.trim().toUpperCase(), c);
  }
  return numberedLikes(plan).map(({ ref, like }) => {
    const claim = claimed.get(ref);
    const quote = typeof claim?.quote === "string" ? claim.quote.replace(/\s+/g, " ").trim().slice(0, 300) : "";
    const answered = claim?.answer === "yes" || claim?.answer === "no";
    const inPosting = answered && quoteInPosting(quote, posting);
    const inFacts = answered && !inPosting && Boolean(companyFacts) && quoteInPosting(quote, companyFacts);
    const found = inPosting || inFacts;
    return {
      like: like.text,
      weight: like.weight,
      status: found ? (claim!.answer as "yes" | "no") : "unknown",
      quote: found ? quote : null,
      ...(inFacts ? { source: "company" as const } : {}),
    };
  });
}
