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

## For the What's new email

Self-hosted installs email their admins a weekly **What's new**, written from
these notes (each release ships them as `whats-new.json`). Four optional keys
make a note read well there; without them the email uses the title and the
first sentence of the note:

```md
---
date: 2030-03-04
title: Reviews finish in half the time
short: Faster reviews
area: Code review
summary: Reviews of large pull requests finish in half the time.
link: /reviewer/
---
```

- `short`: a few words naming the change, for the subject ("Faster reviews,
  Jira epics in Voyages and 4 more"). At most 60 characters.
- `area`: what it is about, the email's group (Voyages, Your machine, Runs and
  planning, Code review, Jira and Navigator, Chat, Notifications, Settings...).
- `summary`: one sentence on what a person can now do. At most 240 characters.
- `link`: the page it is on, an app path such as `/voyages/`, or a
  `https://docs.coderhelm.com/` page.
- `email: no` leaves a note out of the email: website and docs changes,
  pictures, icons, and work that is built but switched off.

## How the page is built

`scripts/import-platform.mjs` reads every file here, newest day first (files of
the same day in file name order), then the notes in `../release-notes-older.md`,
and puts each note under the release that shipped it: the release holding the
first coderhelm-platform pull request the note links, else the first release
published on or after the note's date. `scripts/check-release-notes.mjs` (CI)
checks the file names and front matter.
