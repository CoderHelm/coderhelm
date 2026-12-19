---
date: 2026-12-17
title: Voyages sync with a Jira epic, both ways
short: Voyages synced with a Jira epic
area: Voyages
link: /voyages/
summary: A voyage linked to a Jira epic takes the epic's issues as its items, in rank order, and keeps both sides in step.
---

- **Sync a voyage with a Jira epic.** Under a voyage's **Settings**, **Jira epic**: the epic's issues become the voyage's items, in rank order, with their **Blocks** links, assignees, story points and statuses. An epic syncs with one voyage. See [Voyages](https://docs.coderhelm.com/getting-started/voyages/#synced-with-a-jira-epic) ([#1192](https://github.com/CoderHelm/coderhelm-platform/pull/1192), [#706](https://github.com/CoderHelm/coderhelm/pull/706)).
- **Changes on either side follow.** Issues added to the epic are proposed, issues moved out leave, renames, reassignments, rank and estimates follow Jira, and a status moved by hand closes or reopens an item that isn't running. A change to a running item never happens under its run: the voyage asks.
- **CoderHelm moves the Jira issue as the run goes**, to in progress, in review and done, along your workflow, and says so on the issue when the workflow has no move it can take.
- **Keep Jira's or Keep CoderHelm's now applies the choice.** Before, a clash's choice was only logged. The voyage's **Jira** card shows each clash with both values, when the epic was last read, why it can't be read, and **Sync now**.
- Every sync change is in the voyage's decisions log, with who made it and where. The Jira app update needs no new permissions, so Jira installs it on its own.
