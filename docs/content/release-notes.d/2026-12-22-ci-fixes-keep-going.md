---
date: 2026-12-22
title: "Red checks that only CI runs are fixed until they pass"
short: Fixes continue on checks only CI runs
area: Pull requests
summary: CoderHelm keeps pushing small, measured fixes for a check only CI can run, remembers each one and CI's answer, and ends with one clear note.
link: https://docs.coderhelm.com/concepts/test-fixes/#when-ci-stays-red
---

- **No more stopping after one fix.** A visual, preview or browser check that only CI runs used to get one fix before it went to a person. Now CoderHelm pushes one small fix at a time, each for one named cause, and CI judges each one.
- **It remembers what it tried.** Every pushed fix and CI's answer to it are kept on the run. The next round starts from that list and never pushes the same change twice.
- **It stops for real reasons only.** The check passes, the same failure survives several different fixes, a person must do a named step, or a token limit or the ceiling of automatic pushes is reached. It never stops because one step ran out of time.
- **One clear note.** The run page says what failed, what was tried and who acts next, with no storage links and no notes that contradict each other.
- **Retry goes to what was red.** Retry on a run that stopped on a red check goes straight back to it on the same pull request, from the fixes already tried, without planning or building again. Its counts start afresh, so the same failure isn't held against the first new fix.
