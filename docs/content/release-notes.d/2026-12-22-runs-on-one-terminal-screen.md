---
date: 2026-12-22
title: "Runner 0.1.13: every run of yours on one terminal screen"
short: Your runs on one terminal screen
area: Your machine
summary: Type coderhelm to see every run of yours live, look inside one, answer it, write to it, take it over or cancel it, without leaving the terminal.
link: https://docs.coderhelm.com/run-on-your-machine/#your-runs-in-a-terminal
---

- **One screen for everything.** `coderhelm` on its own (or `coderhelm watch`) shows what needs you first, then what works now, then how your last runs ended. Runs in CoderHelm's cloud and on your other machines are there too, each with its place.
- **It says what really happened.** A run ends as a pull request, no change needed, cancelled, or failed with the reason. A finished plan says that coding comes next.
- **Look inside a run.** Enter shows what it does now, its plan and its live log. Press `s` to write to it. Your message shows as queued until the run reads it, then as delivered.
- **Answer, take over, move or cancel.** The last line names only the keys that work on the picked run. Cancelling asks first and says what happens to the branch, the pull request and the ticket. `coderhelm cancel <run>` does the same from a script.
- **Cancelling stops the machine too.** Claude stops on the machine that worked on the run, and work it hadn't sent yet is kept there as a patch. A cancelled run is no longer offered to a machine or moved to the cloud.
- **Try again.** `coderhelm retry FWY-409` retries a run that failed or was cancelled, like the button on its page. `--here` or `--cloud` picks where.
- **The same style everywhere.** `coderhelm runs`, `status`, `logs` and setup share it. Colours follow your terminal, `NO_COLOR` turns them off, and output that isn't a terminal stays plain text.
