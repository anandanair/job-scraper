"use client";

/** localStorage: the "first matches are ready" notification was shown for this run. */
export const NOTIFIED_KEY = "shortlisted:first-run-notified";

/**
 * Desktop app only: an OS notification when the first matches are ready and the user isn't
 * looking at Shortlisted. Fires once per run (keyed by the run's start time). Clicking it brings
 * the window back, where the setup screen or the dashboard already shows the matches.
 */
export function notifyFirstMatchesReady(since: string, scored: number): void {
  if (typeof window === "undefined" || !window.shortlistedDesktop) return;
  if (typeof Notification === "undefined") return;
  if (document.visibilityState === "visible" && document.hasFocus()) return;
  try {
    if (localStorage.getItem(NOTIFIED_KEY) === since) return;
    localStorage.setItem(NOTIFIED_KEY, since);
  } catch {
    return;
  }

  const body =
    scored > 0
      ? `${scored} ${scored === 1 ? "job is" : "jobs are"} scored against your resume. Open Shortlisted to see them.`
      : "Open Shortlisted to see them.";
  try {
    const notification = new Notification("Your first job matches are ready", { body });
    notification.onclick = () => {
      void window.shortlistedDesktop?.showWindow?.();
      window.focus();
    };
  } catch {
    // Notifications unavailable (e.g. turned off in the OS): the screen still shows the result.
  }
}
