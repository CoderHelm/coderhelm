---
date: 2026-12-22
title: Merge conflicts, lockfiles and several repositories stay on your machine
short: Conflicts on your machine
area: Your machine
summary: A run on a person's machine now settles merge conflicts, rebuilds lockfiles and checks every repository of a ticket there. CoderHelm's cloud verifies the result and pushes it.
---

- **Merge conflicts.** When the base branch and the pull request change the same lines, your machine settles them. CoderHelm makes the merge commit from both sides and pushes nothing if a check fails.
- **Lockfiles.** Your machine rebuilds the lockfile. CoderHelm compares every new entry with the public registry and takes the file only when all of them match. This covers npm, pnpm, Cargo and Go.
- **Several repositories.** Each repository a ticket changes gets its own fresh copy, checks and review on your machine.
- **Fixed:** a run across several repositories keeps working in all of them, on the same branches, after your machine hands in its work.
