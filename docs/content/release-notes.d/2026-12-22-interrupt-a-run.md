---
date: 2026-12-22
title: "Runner 0.1.22: interrupt a run and tell it what to do instead"
short: Interrupt a run on your machine
area: Your machine
summary: Press i to stop a run where it is without losing its work, tell it something, and let it go on in the same conversation.
link: https://docs.coderhelm.com/run-on-your-machine/#your-runs-in-a-terminal
---

- **Interrupt.** Press `i` in `coderhelm`, or run `coderhelm interrupt <run>`. Claude stops at once, its work and conversation stay, and it waits for you. Waiting doesn't count against the run's time limits, and its place is free for another ticket.
- **Go on.** Write to it with `s`, or press `c` (`coderhelm continue <run>`) to let it go on as it was. An interrupted run never goes on by itself or moves to the cloud.
- **Say it now.** `Ctrl-S` sends a message the run reads at once, not after its step. Messages to a run on this machine reach it within a second.
- **Cancelling is quick.** Claude and everything it started for the run stop within a few seconds. Your own Claude sessions on the machine go on.
- **See its changes.** `d` or `coderhelm diff <run>` shows what the run changed so far.
- **Try again and start.** On the screen, `r` tries a run again that failed or was cancelled, and `+` starts a ticket on this machine by its key.
- **For scripts.** `coderhelm wait <run>` comes back when a run ended or needs you, `coderhelm show <run>` says all about one, and `coderhelm watch --json` prints one line for each change. `interrupt`, `continue`, `diff` and `say` take `--json`.
- **One row for each ticket.** The list shows a ticket's newest run, says why it failed or needed no change, and opens the earlier runs with `e`. With nothing running it says whether this machine is ready and what waits for you.
- **Easier to follow.** The terminal's tab says how many runs need you. `CODERHELM_SCREEN_READER=1` gives lines in words instead of a screen, and Reduce motion is respected.
