---
date: 2026-12-23
title: Changes you make in a run you took over stay with you
short: Push your own changes
area: Your machine
link: https://docs.coderhelm.com/run-on-your-machine/#take-a-run-over-and-give-it-back
summary: When you change the code in a run you took over, CoderHelm shows the exact commands to push it, and the copy stays on your machine.
---

- **Your changes stay in the copy.** CoderHelm can't take changes back from a machine yet. `coderhelm giveback` now says so and prints the commands that push your work to GitHub, and nothing is removed. Then open a pull request from that branch and close the run ([#1375](https://github.com/CoderHelm/coderhelm-platform/pull/1375)).
- **Every copy is named.** A run in several repositories gets a push for each one. A fix round's work goes to its pull request's own branch. No command forces a push, so newer commits there are never written over.
- **No code changed? It goes on.** When neither you nor Claude changed code in the round, and the run has one repository, giving it back works as before: CoderHelm goes on from the run's branch.
- **Taking over a busy run keeps its copy.** The copy is there when you take the run over, also when Claude is in the middle of a step.
- **A machine that was asleep is asked first.** If it slept while you took the run over, the run page waits for it before the run goes on.

### Known limits

- **What git doesn't commit goes with the copy.** When no code changed, giving a run back removes its copy. A stash, a file git ignores or a repository inside the copy goes with it, so take those out first.
- **Push the same day.** Apps up to 0.1.23 clear a copy away after about a day, also while you still have the run.
