# Release notes

These notes are written for people who use Shortlisted. They become the GitHub Release text and the app's **What's new** page (`/whats-new`).

## How it works

1. **While you work on a branch**, keep one notes fragment: `release-notes/next/<branch-name>.md`, with slashes turned into dashes (`fix/login-loop` → `fix-login-loop.md`). Update it as the branch grows.
2. **When a release is published**, CI (`web/scripts/release-notes.ts`) merges every fragment in `next/` into one set of notes. It uses them as the GitHub Release, then files them as `release-notes/<version>.md` on `main` and empties `next/`.
3. **In the app**, `/whats-new` shows notes from this folder for installed versions and from GitHub for versions not installed yet. In development, the current fragments show as "Next release".

A release with no fragments falls back to its `CHANGELOG.md` section, cleaned up automatically.

Preview what the next release will say:

```sh
npx tsx web/scripts/release-notes.ts next
```

## Writing a fragment

A small fix needs only one line:

```md
### Fixed

- Saving a job no longer resets your filters.
```

A feature adds cards (`Title — text`, with a spaced em dash), and an optional icon line above each one:

```md
### What's New

<!-- icon: bell -->
- Follow-up reminders — Shortlisted tells you when it's time to check in on an application.

### Improved

- Faster Jobs page — The list loads in about half the time.

### Fixed

- Short line about something that works now.

### Before you update

- Anything people should know first (database changes, new settings to check).
```

A big release can also set the headline in a header block. Add `lead: true` when this fragment should headline the release over the others:

```md
---
lead: true
title: Smarter follow-ups
summary: One or two plain sentences about the release.
---
```

## Rules

- **Write for users.** Say what they can now do or what works now, in plain words. No commit scopes, file names, function names or jargon.
- **Sections.** Use the headings `What's New`, `Improved`, `Fixed` and `Before you update`. Keep "What's New" and "Fixed" spelled exactly like this, because older app versions look for those words.
- **Cards.** In What's New and Improved, `Title — text` becomes a card. Keep titles under 60 characters and the text to one or two sentences. Plain bullets work too.
- **Icons.** `sparkles`, `target`, `flame`, `route`, `palette`, `briefcase`, `pen-line`, `chart`, `file-text`, `wand`, `layout`, `bell`, `shield`, `zap`, `rocket`, `search`, `mail`, `home`, `calendar`, `list-checks`. Unknown names fall back to `sparkles`.
- **When to skip a fragment.** Only when users can't notice the change: tests, CI, refactors, contributor docs.
- **Version files.** Don't write `<version>.md` by hand for upcoming work. CI creates it from the fragments.
