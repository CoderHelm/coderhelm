---
date: 2026-12-15
title: Setting up your machine works the first time
short: Machine setup works first time
area: Your machine
link: /machine/
summary: Setting up your machine no longer stops at Claude's sign-in.
---

- **Claude signs in during setup.** On a Mac, the one-line install could stop at Claude's sign-in with `error: EINVAL: invalid argument, kqueue`, because the script was piped into `sh`. Setup now runs the sign-in on your terminal itself, and when you're already signed in to Claude Code it says why runs get their own sign-in: one approval in your browser, your own Claude Code untouched ([#1163](https://github.com/CoderHelm/coderhelm-platform/pull/1163)).
- **`coderhelm` is on your PATH.** The installer adds it for new terminals itself (zsh, bash and fish) and says where, instead of a line to paste. `coderhelm uninstall` takes it out again.
- **Setup ends on the truth.** It waits for the machine's first check-in and says Ready only when it is, or what to fix. `coderhelm status` shows which Claude account runs use.
- **Runner 0.1.1.** Machines update to it by themselves, between runs.
