---
date: 2026-12-23
title: A copy you took over stays until you give it back or delete it
short: Copies you took over stay
area: Your machine
summary: Clean up on your machine no longer removes the copy of a run you took over.
link: https://docs.coderhelm.com/run-on-your-machine#take-a-run-over-and-give-it-back
---

- **Clean up skips it.** The daily clean up and `coderhelm project clean` leave a copy you took over alone, whatever is in it ([#1374](https://github.com/CoderHelm/coderhelm-platform/pull/1374)).
- **New rounds work beside it.** When the same run goes on, its next round gets a folder of its own.
- **Uninstall asks first.** `coderhelm uninstall` lists the copies you changed before it deletes anything. Setup by somebody else on the same Mac stops and names the folder.
- **What still deletes it.** Removing the machine from the team, or turning local runs off, still clears the machine.

This needs runner 0.1.24. The app updates itself; `coderhelm update` does it now.
