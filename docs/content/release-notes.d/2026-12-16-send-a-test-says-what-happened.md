---
date: 2026-12-16
title: Send a test says what your Mac did with it
short: Send a test says what happened
area: Notifications
link: /settings/notifications/
summary: Send a test now says whether your Mac showed the notification, not just that it was sent.
---

- **Send a test waits for your machine's answer.** The desktop row follows each machine for up to a minute and says **delivered** only when macOS took the notification from CoderHelm's own app. An older app that shows notifications as Script Editor is **not confirmed**, with the line to run `coderhelm update`. Notifications turned off for CoderHelm, a machine that's offline, or no machine at all each get their own line, and nothing is ever called sent when nothing will take it ([#1189](https://github.com/CoderHelm/coderhelm-platform/pull/1189)).
- **The runner updates itself again.** Runner releases are published as pre-releases, which the runner's update check skipped, so installs stayed on the version they were installed with. It now finds the newest signed runner release whatever its label ([#1189](https://github.com/CoderHelm/coderhelm-platform/pull/1189)).
- **Turn on in this browser no longer gives up silently.** When Chrome hides its question, or the person closes it, the row says how to answer it and offers **Turn on again**. When the browser blocks CoderHelm, the row names where to allow it in Chrome, Safari or Firefox.
