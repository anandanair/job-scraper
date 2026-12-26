/** Which parts of the phone layout (below 768px) show on which page. Pure, so it can be tested. */

export type PhoneTab = "home" | "jobs" | "applied" | "more";

/** First path parts under /jobs that are lists, not a job's id. */
const JOB_LISTS = new Set(["matches", "interested", "maybe", "new", "top-matches", "tailored", "applied"]);

export function isSetupPath(pathname: string): boolean {
  return pathname === "/setup" || pathname.startsWith("/setup/");
}

/** The bottom bar tab to highlight. Pages opened from More (Resume, Analytics...) highlight More. */
export function activePhoneTab(pathname: string): PhoneTab {
  if (pathname === "/" || pathname === "/sort") return "home";
  if (pathname === "/jobs/applied" || pathname.startsWith("/jobs/applied/")) return "applied";
  if (pathname === "/jobs" || pathname.startsWith("/jobs/")) return "jobs";
  return "more";
}

/**
 * Pages that take over the whole phone screen: sorting, one job and applying to it. They bring
 * their own header (with Back) and buttons, so the app header and bottom bar are hidden.
 */
export function isPhoneFullScreen(pathname: string): boolean {
  if (pathname === "/sort") return true;
  const [root, id] = pathname.split("/").filter(Boolean);
  return root === "jobs" && Boolean(id) && !JOB_LISTS.has(id);
}
