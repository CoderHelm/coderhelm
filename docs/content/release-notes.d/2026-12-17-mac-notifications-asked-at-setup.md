---
date: 2026-12-17
title: Setup asks macOS to allow notifications while you're there
short: Notifications allowed at setup
area: Your machine
link: /machine/
summary: Setup asks macOS to allow notifications while you are at the terminal, then sends one to show it works.
---

- **Asked while you look.** `coderhelm setup` asks macOS for permission from your terminal and waits for your answer, then sends one notification, "CoderHelm is set up". If notifications are off and macOS won't ask again, System Settings opens at CoderHelm's notifications and the terminal waits until you turn them on. `coderhelm notifications` shows what macOS allows, `coderhelm notifications test` sends one, and `coderhelm notifications fix` turns them on ([#1210](https://github.com/CoderHelm/coderhelm-platform/pull/1210)).
- **Off in macOS, on the settings page.** The Desktop app row in Settings, Notifications says when macOS keeps CoderHelm's notifications off on one of your Macs. **Open settings on my Mac** opens the right page of System Settings on that Mac, and **Send a test** waits until they're on.
- **Send a test finishes quickly.** A desktop test now gives each machine 15 seconds to answer, then says what happened. It no longer sits on "Sending...".
