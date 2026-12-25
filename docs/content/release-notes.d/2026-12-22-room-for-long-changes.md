---
date: 2026-12-22
title: Large changes and plans are cut off less often
---

- **More room for long replies.** When CoderHelm writes code, fixes a review or CI, or plans a ticket on the newest Claude models, it now has about eight times the room for one reply, so a large change is less often cut and taken up again. Only what the model writes counts toward your token limits ([#1343](https://github.com/CoderHelm/coderhelm-platform/pull/1343)).
- **Answers that don't fit are asked for again.** When a model couldn't put its answer in the form CoderHelm asked for, that answer is dropped, nothing in it runs, and it is asked for again.
- **Slow commands.** After a slow command, Claude Opus 5.6 is told to make slow commands finish sooner, for example by running parts of a test suite side by side. It still runs every check.
- **Repositories with long checks.** Where checks often take more than five minutes, a run's conversation stays cached for an hour, so a long check doesn't make the next step pay for all of it again.
