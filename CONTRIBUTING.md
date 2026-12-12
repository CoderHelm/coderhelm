# Contributing

PR text (title, description and commit messages) describes the behaviour and the code change only, never details from a customer install; the Public text guard check enforces it.

## Release notes

A change people will notice gets a note on the [changelog](https://docs.coderhelm.com/changelog/). Add it as its own file, `docs/content/release-notes.d/<yyyy-mm-dd>-<slug>.md`, with `date` and `title` front matter and the note as its body; [the README there](docs/content/release-notes.d/README.md) has an example. Never edit `docs/content/release-notes.md` (gone) or add notes to `docs/content/release-notes-older.md`: CI fails either. One file per note means pull requests never conflict over the changelog.
