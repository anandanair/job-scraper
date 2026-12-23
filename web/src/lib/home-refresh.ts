/**
 * Going back to Home shows the page as it was left. Screens that change jobs (sorting, applying, a
 * job's page) call markHomeChanged(), and Home then loads fresh data once when it opens.
 */
let changed = false;

export function markHomeChanged() {
  changed = true;
}

/** True once after a change. */
export function takeHomeChanged(): boolean {
  const was = changed;
  changed = false;
  return was;
}

/**
 * Jobs already kept, passed or put off since the app was opened. Going back to the sorting screen
 * shows its old list, so it leaves these out.
 */
export const sortedJobs = new Set<string>();
