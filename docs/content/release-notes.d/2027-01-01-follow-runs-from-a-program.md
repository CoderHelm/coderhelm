---
date: 2027-01-01
title: See what every run does now from a script
short: Follow runs from a script
area: Your machine
summary: coderhelm runs --json and coderhelm show --json now say what each run works on, since when, with which model, how far its plan is and what you can do with it.
link: https://docs.coderhelm.com/run-on-your-machine/#follow-runs-from-a-program
---

- **All runs in one call.** `coderhelm runs --json` has a new list, `all`: every run once, in the cloud or on a machine, with whether it works, what it does now and what you may do with it.
- **One run in full.** `coderhelm show <run> --json` adds the plan with its tasks, the steps, the model, the context in use, and the pull request with its checks and review.
- **Only what is known.** A field nobody can say yet is left out, never guessed.
- **In the API too.** `GET /api/runs/{run_id}` has the same facts in `now`. Your machine needs runner 0.1.41 for the two commands: `coderhelm update` installs it.
