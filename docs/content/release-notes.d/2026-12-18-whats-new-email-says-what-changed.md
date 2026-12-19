---
date: 2026-12-18
title: The What's new email says what you can now do, in plain words
short: A clearer What's new email
area: Settings
summary: The weekly What's new email for self-hosted installs names the changes in its subject and lists each with one sentence and a link.
link: /settings/system/
---

- **What changed, not which versions.** The weekly **What's new** email for self-hosted installs is written from these release notes. Its subject names the changes ("Planning on your Mac, Jira epics in Voyages and 6 more"), and each change has a short title, one sentence and a link to its page, grouped by what it is about, newest first. Version names, commit hashes and the text of the GitHub release are gone.
- **Each change once.** A change is told once, however many releases on your channel carried it. With nothing new since the last email, none is sent. A release that ships without notes is skipped.
- **Where your install stands, at the bottom.** One small line says which release this install runs, whether an update is ready to install, with **Update now**, and when it checked, in the time zone of your update settings.
- **Notes ship with each release.** Every self-host release carries its notes as `whats-new.json`. With **Send email through CoderHelm**, CoderHelm's mail service reads them from the release and your install names only which are new; with your own Amazon SES, the install writes the same email ([#1234](https://github.com/CoderHelm/coderhelm-platform/pull/1234)). Notes can set a short name, an area, a one-sentence summary and a link for the email (see the README beside these notes).
