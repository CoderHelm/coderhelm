---
date: 2026-12-23
title: Work from your machine goes on top of what's on the branch
short: Branches only move forward
area: Your machine
link: https://docs.coderhelm.com/run-on-your-machine/#when-your-laptop-is-off
summary: When your machine finishes a round, its work goes on top of the commits already on the branch. A real clash leaves the branch as it is, and the run says so.
---

- **Your commits stay.** If someone commits to the branch while your machine works, CoderHelm merges the two ([#1385](https://github.com/CoderHelm/coderhelm-platform/pull/1385)).
- **A clash is said, not settled by force.** When both changed the same lines, the branch stays as it is, the run says which branch, and CoderHelm's cloud goes on from there.
- **Someone else's commits go to the cloud.** When a fix is needed on a branch that has another person's commits, CoderHelm's cloud does it instead of your machine.
