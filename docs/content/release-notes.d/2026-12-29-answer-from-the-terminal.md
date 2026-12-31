---
date: 2026-12-29
title: "Runner 0.1.39: answer a run from the terminal"
short: Answer a run from the terminal
area: Your machine
summary: coderhelm show prints what a run asks, and coderhelm answer sends your reply, so the work goes on without opening the run page.
link: https://docs.coderhelm.com/run-on-your-machine/#your-runs-in-a-terminal
---

- **See the question.** `coderhelm show FWY-412` prints each question, why it matters, the answers the run found, and what it checked before it asked.
- **Answer it there.** `coderhelm answer FWY-412 "Online stores only"` replies as you, and the work goes on in a new run. With no words, it asks you each question in turn.
- **In the cloud or on a machine.** It works for any run of your team that you may answer on its page.
- **For scripts.** `show --json` has the questions, and `answer --json` reads the answers from standard input.
