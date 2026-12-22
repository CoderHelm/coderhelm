---
date: 2026-12-22
title: See whether a merged change really fixed the problem
short: Changes watched after they deploy
area: Runs and planning
summary: Once a merged change is in production, CoderHelm says whether the problem stopped and whether anything got worse.
link: https://docs.coderhelm.com/concepts/after-a-deploy
---

- **After the deploy.** Once a merged change is in production, CoderHelm says whether the problem it was for stopped, and whether anything got worse. It compares your logs with the same hours on earlier days, and says so when it can't tell ([coderhelm-platform#1322](https://github.com/CoderHelm/coderhelm-platform/pull/1322), [coderhelm#791](https://github.com/CoderHelm/coderhelm/pull/791)).
- **When something got worse,** the person who merged the change is told once, with the evidence. They can start a fix or open a revert. CoderHelm never merges or reverts by itself.
- **You choose what is watched.** Each repository can watch CoderHelm's pull requests, all of them or none, under **After merge** in its review settings. Starting a fix by itself is there too, and is off.
