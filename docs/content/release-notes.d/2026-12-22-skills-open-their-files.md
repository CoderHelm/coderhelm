---
date: 2026-12-22
title: Runs open your skills' reference files and scripts
short: Skills in runs on your machine
area: Your machine
summary: Runs on your machine can read a skill's reference files and run the scripts you allowed. Needs runner 0.1.21.
---

- **Fixed:** with [Use my setup](/docs/run-on-your-machine#use-my-setup), a run could load a skill but not open its reference files or run its scripts. Now it can, and it still can't change them. Scripts run only when you allowed them for that skill.
- **Fixed:** when a run can't open part of a skill, its page says so instead of listing the skill as used.

Your machine updates by itself. To update now, run `coderhelm update`.
