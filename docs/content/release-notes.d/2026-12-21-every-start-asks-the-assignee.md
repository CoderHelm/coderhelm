---
date: 2026-12-21
title: Every run start asks who the ticket is assigned to now
short: Runs reach the assignee's Mac from every start
area: Your machine
summary: Retry, Start over, answers, Start, wakes and Voyages items all ask the tracker who the ticket is assigned to now, and your own ticket started by hand goes to your Mac.
link: https://docs.coderhelm.com/docs/run-on-your-machine/
---

- **Retry and Start over keep the assignee.** A run started again from an earlier run goes where that run went, so it reaches the assignee's Mac instead of planning in the cloud ([#1284](https://github.com/CoderHelm/coderhelm-platform/pull/1284)).
- **A manual start asks the tracker now.** Retry, Start over and Start ask Jira (or GitHub) who the ticket is assigned to now, so a reassigned ticket follows its new assignee. If the tracker doesn't answer in a few seconds, the run goes where the earlier runs went. Starting a ticket assigned to you by hand sends it to your Mac ([#1295](https://github.com/CoderHelm/coderhelm-platform/pull/1295)).
- **One step for every start.** The label, Give, For you, Navigator, a Jira comment, an answer, a wake, a Voyages item, `coderhelm start`, the MCP tools and a run CoderHelm starts again by itself all go through the same step before the run is written. A run that continues keeps the place it started in.
- **No silent cloud.** When no assignee is found, the run page says so: "Planned in CoderHelm's cloud: no assignee was found for ACME-412 in Jira".
