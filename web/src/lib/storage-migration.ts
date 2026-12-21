/**
 * Browser storage keys renamed with the app (JobTrack → Shortlisted, v3.4), old → new.
 * STORAGE_MIGRATION_SCRIPT runs inline in <head> before anything reads them (the color theme
 * script included), so saved choices carry over. storage-migration.test.ts checks every new
 * name against the constant the app reads.
 * TODO(rename cleanup, after 2027-06-21): drop.
 */
export const LEGACY_STORAGE_KEYS: Readonly<Record<string, string>> = {
  "jobtrack-palette": "shortlisted-palette",
  jobtrack_whats_new_seen: "shortlisted_whats_new_seen",
  jobtrack_skipped_version: "shortlisted_skipped_version",
  jobtrack_update_snooze_until: "shortlisted_update_snooze_until",
  jobtrack_update_toasted: "shortlisted_update_toasted",
  "jobtrack-tailor-editor-open": "shortlisted-tailor-editor-open",
  "jobtrack:first-run-since": "shortlisted:first-run-since",
  "jobtrack:first-run-notified": "shortlisted:first-run-notified",
  "jobtrack:resume-review-pending": "shortlisted:resume-review-pending",
};

/** Copies each old key to its new name (unless already set), then removes the old key. */
export const STORAGE_MIGRATION_SCRIPT = `(function(){try{var m=${JSON.stringify(
  LEGACY_STORAGE_KEYS,
)},s=window.localStorage;for(var o in m){var v=s.getItem(o);if(v!==null){if(s.getItem(m[o])===null)s.setItem(m[o],v);s.removeItem(o)}}}catch(e){}})();`;
