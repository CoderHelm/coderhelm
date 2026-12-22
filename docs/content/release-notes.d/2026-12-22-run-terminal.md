---
date: 2026-12-22
title: Watch a cloud run's terminal from its page
short: A cloud run's terminal, live
area: Runs and planning
summary: The run page has a Terminal tab with every command a cloud run ran and what each printed, a few seconds behind while it works and kept for 30 days.
link: /getting-started/first-run/
---

- **A Terminal tab on the run page.** Installs, checks and every other command a cloud run starts show there with their output and colors and how each ended. While the run works, new output arrives a few seconds after it is printed. If your connection drops, the page picks up where it stopped.
- **The same view afterwards.** A finished run keeps its terminal for 30 days. Search it, or copy all of it as plain text.
- **Who can see it.** Anyone on the team who can open the run. The kinds of tokens, keys and passwords CoderHelm knows are masked before output is kept. A command keeps its first 256 KB and a run its first 8 MB, and the terminal says when it left output out.
- **Your own machine.** Work on your machine is followed there with `coderhelm attach`, as before.
