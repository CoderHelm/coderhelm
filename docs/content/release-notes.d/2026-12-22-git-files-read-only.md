---
date: 2026-12-22
title: A run on your machine can't change git's own files
short: Git's files are read-only for runs
area: Your machine
summary: Runner 0.1.16 keeps git's settings, hooks and your branches read-only for a run, and needs Claude Code 2.1.341 or newer.
link: /machine/
---

- **Read-only.** A run commits in its own copy as before. It can't change git's settings, hooks or submodule settings, and in your own clone it can't change your branches or other worktrees.
- **Repositories inside a copy.** A git repository a run creates inside its copy is left out of the change, and `coderhelm logs` says so. Your submodules work as before.
- **Claude Code 2.1.341 or newer.** A machine with an older one gets no runs. Your machine, `coderhelm status` and `coderhelm fix` say it's too old, with the fix: `claude update`.
