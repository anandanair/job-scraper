import assert from "node:assert/strict";
import {
  cleanCompanyName,
  extractRiskSignals,
  isAmbiguousCompanyName,
  isValidCompanyIntelItem,
  matchesEntityStrictly,
  type EntityContext,
} from "../src/lib/company-intel/validators";
import { parseJobUrlHints } from "../src/lib/company-intel/entity-resolve";

// 1. Clean company name
assert.equal(cleanCompanyName("Grab Holdings Pte. Ltd. (Singapore)"), "Grab");
assert.equal(cleanCompanyName("Stripe, Inc."), "Stripe");
assert.equal(cleanCompanyName("KAISHI PARTNERS PTE. LTD."), "KAISHI PARTNERS");

// 2. Ambiguous detection
assert.equal(isAmbiguousCompanyName("Grab"), true);
assert.equal(isAmbiguousCompanyName("Wise"), true);
assert.equal(isAmbiguousCompanyName("Linear"), true);
assert.equal(isAmbiguousCompanyName("Anthropic"), false);

// 3. Reject common-word false positives & consumer support noise on Reddit
const grabCtx: EntityContext = {
  cleanName: "Grab",
  aliases: ["Grab Holdings"],
  domain: "grab.com",
  location: "Singapore",
  industry: "Technology",
};

assert.equal(
  isValidCompanyIntelItem(
    {
      source: "reddit",
      title: "Grabbing coffee before my interview tomorrow",
      snippet: "Any tips for staying calm?",
      url: "https://www.reddit.com/r/jobs/comments/abc/grabbing_coffee/",
      subreddit: "jobs",
      points: 45,
      commentsCount: 12,
    },
    grabCtx
  ),
  false,
  "Substring 'Grabbing' must NOT match 'Grab'"
);

assert.equal(
  isValidCompanyIntelItem(
    {
      source: "reddit",
      title: "My Grab driver cancelled on me in the rain",
      snippet: "Customer service refused a refund for my GrabFood delivery order.",
      url: "https://www.reddit.com/r/singapore/comments/xyz/grab_driver/",
      subreddit: "singapore",
      points: 120,
      commentsCount: 40,
    },
    grabCtx
  ),
  false,
  "Consumer/rider complaint must NOT pass as employer intel"
);

assert.equal(
  isValidCompanyIntelItem(
    {
      source: "reddit",
      title: "Anyone working at Grab Singapore as a software engineer? How is WLB?",
      snippet: "Got an interview loop next week, curious about engineering culture and TC.",
      url: "https://www.reddit.com/r/askSingapore/comments/123/grab_swe/",
      subreddit: "askSingapore",
      points: 18,
      commentsCount: 9,
    },
    grabCtx
  ),
  true,
  "Genuine employer/SWE Reddit thread in Singapore MUST pass"
);

assert.equal(
  isValidCompanyIntelItem(
    {
      source: "reddit",
      title: "Grab interview",
      snippet: "Thoughts?",
      url: "https://www.reddit.com/r/jobs/comments/dead/grab/",
      subreddit: "jobs",
      points: 1,
      commentsCount: 0,
    },
    grabCtx
  ),
  false,
  "Low-engagement dead Reddit thread must be dropped by floor"
);

// 4. Ambiguous HN filtering
const linearCtx: EntityContext = {
  cleanName: "Linear",
  aliases: [],
  domain: "linear.app",
  location: "San Francisco",
};

assert.equal(
  isValidCompanyIntelItem(
    {
      source: "hackernews",
      title: "Linear algebra for graphics programmers",
      snippet: "https://example.com/linear-algebra",
      url: "https://example.com/linear-algebra",
      points: 200,
      commentsCount: 40,
    },
    linearCtx
  ),
  false,
  "Linear algebra HN post must NOT match Linear company"
);

assert.equal(
  isValidCompanyIntelItem(
    {
      source: "hackernews",
      title: "How Linear builds fast sync engines",
      snippet: "https://linear.app/blog/sync-engine",
      url: "https://linear.app/blog/sync-engine",
      points: 350,
      commentsCount: 85,
    },
    linearCtx
  ),
  true,
  "Domain-anchored Linear HN post MUST pass"
);

// 5. Job URL ATS hints
assert.deepEqual(parseJobUrlHints("https://boards.greenhouse.io/stripe/jobs/12345"), {
  domain: null,
  atsProvider: "greenhouse",
  atsSlug: "stripe",
});
assert.deepEqual(parseJobUrlHints("https://careers.figma.com/jobs/123"), {
  domain: "figma.com",
  atsProvider: null,
  atsSlug: null,
});

// 6. Risk extraction
const risks = extractRiskSignals([
  {
    id: "hn_1",
    source: "hackernews",
    title: "Acme announces 15% layoffs across engineering",
    url: "https://news.ycombinator.com/item?id=1",
    snippet: "Restructuring notice sent to staff",
  },
]);
assert.equal(risks.length, 1);
assert.ok(risks[0].includes("Layoff / Restructuring Signal"));
assert.ok(matchesEntityStrictly("Stripe engineering", "payments api", "https://stripe.com", { cleanName: "Stripe", aliases: [], domain: "stripe.com" }));

console.log("✓ All Company Intel v2 validator assertions passed!");
