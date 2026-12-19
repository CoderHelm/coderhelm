---
date: 2026-12-16
title: Runs on your machine work in your own clone, with your local files, shell and setup
short: Runs in your own clone
area: Your machine
link: /machine/
summary: Runs on your machine work in your own clone, with your local files, shell and setup.
---

- **Your clone.** Your machine has a new section for each repo, **How this repo runs on your Mac**. The runner finds your clone by its GitHub address, and runs work in a new git worktree of it at the base branch. Your branch, changes and files are never touched. A clone that moved or went falls back to CoderHelm's own copy, and the run page says why.
- **Local files brought along.** Gitignored files the app needs, such as `.env.local`, local config and a repo `.npmrc`, are suggested by name and copied into the run's copy once you save. They never leave your machine and are never uploaded. Claude can't read them; the app's own commands can.
- **Your shell, setup and checks.** Runs use your login shell's PATH and version managers (mise, nvm, asdf, Homebrew, direnv), run your setup command once before Claude starts, and check their work with the repo's tests, lint and git hooks. Each is filled in from the repo and yours to change.
- **Ports and monorepos.** A run's own server gets a free port so it never meets yours, and in a monorepo you pick the package runs work in.
- **The run page tells the truth.** **Works in** names the worktree and the commit it started from, and **Your files** lists the local files copied in.
- **In a terminal.** `coderhelm project` shows how each repo runs, and `scan`, `link`, `use` and `clean` change it.
