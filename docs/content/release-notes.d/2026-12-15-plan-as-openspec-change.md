---
date: 2026-12-15
title: The plan on a pull request's branch is an OpenSpec change
short: Plans as OpenSpec changes
area: Runs and planning
link: /plans/
summary: The plan added to a pull request's branch is an OpenSpec change folder your tools can read.
---

- **Plans that pass `openspec validate`.** With **Add the plan to the pull request** on, CoderHelm now commits the plan as an OpenSpec change folder, `openspec/changes/<ticket>/`, with a proposal that has its **Why** and **What Changes**, the design, the tasks, the acceptance scenarios and the change's `.openspec.yaml`. Before, it went to `openspec/specs/<ticket>/`, where OpenSpec expects your agreed specs, so `openspec validate` failed in repositories that use OpenSpec and `openspec archive` could not pick the plan up. Branches opened before keep their files where they are ([#1159](https://github.com/CoderHelm/coderhelm-platform/pull/1159)).
