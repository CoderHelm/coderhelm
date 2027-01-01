---
date: 2027-01-01
title: See which task a run in the cloud is at
short: Which task a cloud run is at
area: Your machine
summary: A run in the cloud now says which task of its plan it is at, when each one began and ended, how hard its model thinks and how much of its context is in use.
link: https://docs.coderhelm.com/run-on-your-machine/#follow-runs-from-a-program
---

- **The task it is at.** `coderhelm show <run> --json` has the state of each task of a cloud run while it codes, with the times it began and ended.
- **What works on it.** The model, the effort and the context in use are there for cloud runs too, from the last answer of the agent that works.
- **Several repositories on a machine.** Tasks are numbered through the whole plan, so Claude can report each of them and none is mixed up with another repository's.
- Runs from before this don't have it, and the fields are left out for them.
