---
date: 2026-12-21
title: Work that needs another pull request waits for it
short: Planned work waits
area: Runs and planning
summary: A run builds everything it can, then waits for the pull request the rest needs and finishes on its own.
link: https://docs.coderhelm.com/concepts/agents/
---

- **The last task waits, the rest is built.** When a planned task needs another ticket's open pull request, the run finishes everything else, gets its checks green and waits for that pull request by name. It spends nothing while it waits, and once that one merges it builds the task on the same pull request ([#1308](https://github.com/CoderHelm/coderhelm-platform/pull/1308)).
- **Rounds that finish nothing stop.** When two rounds in a row finish no planned task, the work stops and the run page says which tasks are left.
- **More of your changed tests are run.** Up to 24 changed test files are run with and without the change, up from 8.
- **The page says why a check didn't run.** When a preview or a device test skips a draft or waits for a label, the run page names it and what starts it. CoderHelm starts none of them by itself there.
