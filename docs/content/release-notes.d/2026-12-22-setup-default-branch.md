---
date: 2026-12-22
title: Setup works the same in every round
short: Setup in every round, and one ask for private packages
area: Your machine
summary: Runner 0.1.18 runs your setup command with the default branch's files, and Claude installs the packages a change adds.
link: /machine/
---

- **Every round.** A run that goes on from work that isn't merged sets up from the default branch's files first, then works on its own files.
- **New packages.** When the change adds packages, Claude installs them in its sandbox. The run page says which files changed.
- **Private registries.** When Claude can't install a package there, the run asks you. The ask shows the command, the commit and the files that changed. One yes runs setup once, for that commit.
- **Your answer only.** Only the machine's owner can answer, on the run page or with `coderhelm allow`.
