---
date: 2026-12-21
title: Runs format code the way CI checks it, and wait for the tickets they build on
short: CI formatting and waiting runs
area: Runs and planning
summary: CoderHelm runs your CI's own formatter before a pull request opens, sets tests up from your unit test job, and waits for every ticket a feature still needs.
link: https://docs.coderhelm.com/getting-started/first-run/
---

- **Formatting never holds a pull request.** A format check that runs only on the changed files is now found and run in the sandbox. Your formatter writes the formatting before the pull request opens, and again when CI is red on it, with no fix attempt spent ([#1304](https://github.com/CoderHelm/coderhelm-platform/pull/1304)).
- **The failure shown is the real one.** A red check names the command and the files. Warnings a tool prints on the way are skipped.
- **A fix is never refused by CoderHelm's own rules and then called no change.** The rules that keep unrelated formatting out of a pull request step aside for a fix that turns a failing check green.
- **Tests run in the right setup.** The setup comes from the job that runs your unit tests on pull requests, with your own composite actions, not from a workflow for tests on devices. An install that left no packages is said as that.
- **A ticket waits for every change it needs.** A ticket that tests or releases a feature other tickets are still building waits for all of them, says which in one line, spends nothing, and goes on once they merge. Runs that failed this way before are set waiting after the update.
- **Clearer words when CoderHelm itself fails.** The run page says it once and briefly, and says that the run is tried again after the next update.
