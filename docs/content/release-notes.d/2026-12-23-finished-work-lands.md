---
date: 2026-12-23
title: Work your machine finished always reaches its branch
short: Finished work always lands
area: Your machine
link: https://docs.coderhelm.com/run-on-your-machine/#when-your-laptop-is-off
summary: When putting finished work on its branch stops halfway, CoderHelm picks it up again by itself, and Retry lands it if the run ended first.
---

- **It goes on by itself.** When the step that puts your machine's work on its branch stops halfway or can't start, CoderHelm picks it up again, up to five times, before it ends the run ([#1383](https://github.com/CoderHelm/coderhelm-platform/pull/1383)).
- **Nothing is pushed twice.** It goes on from the commits it already wrote. Commits somebody made on the branch meanwhile stay.
- **Retry lands it.** If the run ended with finished work still waiting, Retry puts that work on its branch in the same run. Nothing is written again.
