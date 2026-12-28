---
date: 2026-12-22
title: The app on your machine updates before anything else, and says when it can't
short: Updates first on your machine
area: Your machine
summary: Runner 0.1.15 checks for a newer version as soon as it starts, tells you when cosign is missing, and installs only plain language versions.
link: /machine/
---

- **Updates first.** The CoderHelm app on your machine checks for a newer version when it starts, before it looks at your repositories. It still checks between runs.
- **When it can't update.** An update is installed only after cosign has checked it. If cosign isn't installed, Your machine, `coderhelm status` and `coderhelm fix` now say so, with what to do.
- **Toolchains.** With **Toolchains** on, a run installs common languages at the plain versions your `.tool-versions` or `mise.toml` names. Other tools, version lists, plugins, hooks and options in those files are skipped.
- **Tool versions.** The versions shown for a repo are the ones your shell has outside the repo's folder.
