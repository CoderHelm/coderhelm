---
date: 2026-12-21
title: See which runs are on your Mac and which are in the cloud
short: Where each run runs
area: Runs and planning
summary: Every list of runs says where each one runs, and the Runs page counts what is running now on your Mac and in the cloud, with a filter for each.
link: /runs/
---

- **On every row.** Runs, For you, Navigator, plans, voyages and alerts show **Your Mac**, a teammate's machine or **Cloud** on each run. It is the place of the step the run is on, then where its code was written. Hover to see where a run that moved started. A run held for a Mac that is off says **Waiting for your Mac**, and a run whose place isn't decided says nothing.
- **What is running now.** The Runs page says it in one line, such as "2 on your Mac, 1 in the cloud". Click a part to see those runs.
- **A filter you can share.** Pick **On Macs** or **In the cloud**; the choice stays in the address. The API has it too: `GET /api/runs?where=local`, and a `place` on each run.
- **Machine names stay private.** Navigator no longer shows a teammate's machine name to other members. Only its owner and admins see it.
