# Release notes

Hand-written notes for releases that deserve more than the auto-generated changelog. They are optional: a release without a file here uses its `CHANGELOG.md` section, cleaned up automatically.

When a release is published, CI (`web/scripts/release-notes.ts`) uses `<version>.md` as the GitHub Release body. The in-app **What's new** page (`/whats-new`) shows the same notes: from this folder for installed versions, and from GitHub for versions not yet installed.

## Format

Name the file after the version, e.g. `3.1.0.md`, and add it to the release PR before merging.

```md
---
version: 3.1.0
date: 2027-01-10
title: Smarter follow-ups
summary: One or two plain sentences about the release.
---

### What's New

<!-- icon: bell -->
- Follow-up reminders — JobTrack tells you when it's time to check in.

### Improved

- Short line about something that got better.

### Fixed

- Short line about something that works now.

### Before you update

- Anything people should know first (database changes, new settings).
```

- **Sections**: headings containing "New", "Improved", "Fixed" and "Before you update" get their own style. Keep "What's New" and "Fixed" spelled like this, because older app versions look for those words.
- **Cards**: in What's New and Improved, write `Title — text` (with a spaced em dash) to show a card. Keep titles under 60 characters.
- **Icons**: an optional `<!-- icon: name -->` line above a card. GitHub hides it. Names: `sparkles`, `target`, `flame`, `route`, `palette`, `briefcase`, `pen-line`, `chart`, `file-text`, `wand`, `layout`, `bell`, `shield`, `zap`, `rocket`, `search`, `mail`, `home`, `calendar`, `list-checks`. Unknown names fall back to `sparkles`.
- **Wording**: write for people using JobTrack, not developers. Plain words, no commit scopes or jargon.
