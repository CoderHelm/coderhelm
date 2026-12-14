# Release notes, one file per note

The notes on [/changelog/](https://docs.coderhelm.com/changelog/). Each note is
its own file here, so pull requests that each add a note never conflict with
each other. Never edit `../release-notes.md` (it is gone, and CI fails a pull
request that brings it back) or add a note to `../release-notes-older.md` (the
notes written before this folder, kept as they were).

## Add a note

Add one file named `<yyyy-mm-dd>-<slug>.md`, the day the change merges and a
few lowercase words joined by hyphens, for example
`2030-03-04-faster-reviews.md`:

```md
---
date: 2030-03-04
title: Reviews finish in half the time
---

- **Faster reviews.** What changed for the team, in plain words, and the pull
  requests that shipped it ([#123](https://github.com/CoderHelm/coderhelm-platform/pull/123)).
```

- `date` is the same day as the file name.
- `title` is what changed. Start it with `Breaking:` for a change that needs
  action from whoever updates; it goes first in its release.
- The body is the note. Use `###` for a subheading, never a `## <date>` line.
- Leave out CI, pins and dependency bumps.

## How the page is built

`scripts/import-platform.mjs` reads every file here, newest day first (files of
the same day in file name order), then the notes in `../release-notes-older.md`,
and puts each note under the release that shipped it: the release holding the
first coderhelm-platform pull request the note links, else the first release
published on or after the note's date. `scripts/check-release-notes.mjs` (CI)
checks the file names and front matter.
