---
date: 2026-12-22
title: A fix that turned a check green stays
short: Green fixes stay
area: Runs and planning
summary: When a check refuses a value the ticket gave, CoderHelm keeps the version that passes, asks the ticket's owner once and finishes the run.
---

- **The version that passes stays.** When a check needed a change and every check passed with it, no later step of CoderHelm's puts the refused value back. A person's comment or a later fix for a failing check still can ([#1356](https://github.com/CoderHelm/coderhelm-platform/pull/1356)).
- **One question, and no waiting.** When the ticket asked for the refused value, its owner is asked once on the pull request, with what the check reported. One reply gets the exact value; without a reply, the version that passes stays ([#1356](https://github.com/CoderHelm/coderhelm-platform/pull/1356)).
- **Tests keep what they check.** While it finishes planned work or a security fix, CoderHelm may add checks to a test, and no longer loosens one that passed ([#1356](https://github.com/CoderHelm/coderhelm-platform/pull/1356)).
- **Fixed:** when an earlier run took such a fix back, Retry puts the fix and its test back first ([#1356](https://github.com/CoderHelm/coderhelm-platform/pull/1356)).
