---
date: 2026-12-26
title: Open Claude can now get a run your machine has no copy of
short: Open Claude without a copy
area: Your machine
summary: Open Claude can now get a run your machine has no copy of. When it can't, the run's page says why and what to do.
link: https://docs.coderhelm.com/run-on-your-machine/#take-a-run-over-and-give-it-back
---

- **Open Claude without a copy.** Open Claude can now get a run your machine has no copy of. When it can't, the run's page says why and what to do: sign in to GitHub on that computer, ask for access to the repository, or check its connection.
- **Give it back anyway.** With nothing of the run on your machine, **Give it back** goes on from what is on the run's branch. Anything you didn't push isn't included. If CoderHelm keeps work that isn't on the branch yet, it says so and the run stays with you ([#1407](https://github.com/CoderHelm/coderhelm-platform/pull/1407)).
- This needs `coderhelm` 0.1.35 on that machine. It updates itself between runs.
