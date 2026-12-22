---
date: 2026-12-21
title: A run on your machine plans, checks and reviews its work there
short: Your machine does the work
area: Your machine
summary: A run on a person's machine now does its reading, planning, checks and review there, on their own Claude plan. The cloud reads the ticket, scans the change and opens the pull request, and the repository's CI decides.
---

- **Planning stays on your machine.** When your machine is ready, CoderHelm's cloud no longer reads the code before your machine plans, or plans again after it. Your machine checks for work already done, reads what uses the code and opens linked tickets. A plan that lacks something goes back to your machine once.
- **Checks run in a fresh copy on your machine.** The finished commit gets a fresh copy, the checks your CI runs, and its tests run without the change too. The pull request shows the results as your machine's own. Your repository's CI decides, and a check no CI job covers needs someone's approval before CoderHelm merges.
- **What still runs in the cloud.** Real merge conflicts, lockfiles rebuilt after a dependency changed, and the checks of a ticket that changes several repositories. An older CoderHelm on your machine keeps its cloud checks until it updates.
- **Check again in the cloud.** A new team setting, off by default, has CoderHelm's cloud run the checks once more before the pull request opens.
- **Tokens on your Claude plan are counted apart.** Analytics, Token use shows them in their own series, by day and month, never added to cloud use. They never count toward a limit, a budget or a bill.
