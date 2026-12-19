---
date: 2026-12-18
title: A check your machine can't make says so, never reads as a no
---

- **Couldn't check, with why.** When the runner can't get an answer, Your machine, `coderhelm status` and `coderhelm fix` now say "CoderHelm couldn't check ..." with the reason and what to do ([#1252](https://github.com/CoderHelm/coderhelm-platform/pull/1252)). This covers Claude Code's version or sign-in, free disk space, a toolchain, the keychain, the settings file, and your MCP settings. Before, a check like that read as "not installed", "signed out", "disk low" or "not set up", and marked the machine not ready.
- **Nothing is turned off by a failed read.** A settings read on CoderHelm's side that fails is retried instead of showing team work, MCP servers or commands as off.
- **The next runner release**; installs update themselves.
