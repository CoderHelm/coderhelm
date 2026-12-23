---
date: 2026-12-22
title: "Quick checks while a step works, the full checks before it ends"
short: Faster checks during a step
area: Runs
summary: While CoderHelm works, its checks cover only the files it just changed; the full checks on the whole branch still run once before a fix is pushed or a run finishes.
link: https://docs.coderhelm.com/getting-started/first-run/#before-a-ci-fix-is-pushed
---

- **Quicker answers while it works.** A check CoderHelm runs while it edits covers the files it changed in that step, not every package the pull request touches.
- **The full checks still decide.** Before the step ends they run once on every file the branch changes. Only that result lets a fix be pushed or a run finish, and a step without time for them hands them to the next one.
