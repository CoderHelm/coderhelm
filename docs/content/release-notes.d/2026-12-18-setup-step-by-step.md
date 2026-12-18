---
date: 2026-12-18
title: coderhelm setup asks one question at a time, with the arrow keys, and coderhelm settings opens the same editor
---

- **Step by step.** After the sign-ins, `coderhelm setup` asks a few questions in order: the repos it found on your machine (all ticked), your tickets, plans on this machine, team work, your own MCP servers, and notifications. On a Mac, macOS's own notifications prompt shows at that step. Each question starts on its recommended answer, so pressing Enter at every step takes the defaults. A summary at the end lists every setting, with **Save**, **Change another setting** and **Leave without saving** ([#1222](https://github.com/CoderHelm/coderhelm-platform/pull/1222)).
- **Nothing half saved.** Nothing is saved until Save. Escape or Ctrl-C at any point leaves with your settings as they were.
- **`coderhelm settings` opens the same editor** on a terminal. `settings list`, `get` and `set`, `--json` and every setting name work as before.
- **For scripts and screen readers.** With `--yes`, with `CI` set, or with no terminal, setup never asks: it prints the choices and saves them. `--set setting=value` answers a question in advance. `--plain` (or `CODERHELM_PLAIN=1`, or `TERM=dumb`) asks the same questions as numbered lines that never redraw, and `NO_COLOR` turns colour off.
- **Runner 0.1.7**; installs update themselves.
