---
date: 2026-12-22
title: Cancel stops a run within seconds
short: Cancel stops at once
area: Runs and planning
summary: A cancelled run stops its work within seconds, and the page says Cancelling until it has.
---

- **Cancel stops the work at once.** Within a few seconds of **Cancel**, no new step starts, a step under way is dropped, a running command is ended with its output kept, and nothing more is pushed, commented or merged ([#1357](https://github.com/CoderHelm/coderhelm-platform/pull/1357)).
- **Cancelling, then Cancelled.** The run page says **Cancelling** until the work has stopped, and the run notes anything that was about to go out and didn't. Work pushed before the cancel stays ([#1357](https://github.com/CoderHelm/coderhelm-platform/pull/1357)).
- **The same on your machine.** A run on your machine hears the cancel on its next check in, a few seconds later. **Close** and "stop" on the ticket stop a run the same way ([#1357](https://github.com/CoderHelm/coderhelm-platform/pull/1357)).
- **Fixed:** **Retry** right after **Cancel** could let the cancelled work go on beside the new run ([#1357](https://github.com/CoderHelm/coderhelm-platform/pull/1357)).
