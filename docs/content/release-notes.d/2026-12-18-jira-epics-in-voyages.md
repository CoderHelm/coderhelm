---
date: 2026-12-18
title: Your open Jira epics are on the Voyages page, each synced, and nothing runs until you press Start
short: Jira epics in Voyages
area: Voyages
link: /voyages/
summary: Each open Jira epic shows up on the Voyages page as a voyage kept in sync with it, and nothing runs until someone presses Start voyage.
---

- **Your epics, already there.** With Jira connected through the CoderHelm app, each open epic in the projects you use with CoderHelm becomes a voyage synced with it: its issues are the items, in the epic's rank. The Voyages page lists them with the epic's key, status, issues, progress and last read, marked **Synced with Jira**. While the first read runs, the page says it's reading your Jira epics instead of offering to start your first voyage.
- **Nothing runs until someone starts it.** A voyage brought in from an epic opens to its issues with **Start voyage**; until then it costs nothing. **Create and start** on a new voyage now starts it too.
- **New epics come in as they're made**, and every 15 minutes in case an event didn't arrive. Each epic gets one voyage, once: an archived voyage, or one you stopped syncing, isn't brought back. A read that fails changes nothing and the page says why.
- **On by default, one switch to turn it off.** Admins turn off **Bring Jira epics into Voyages** under Settings, Integrations, Jira; nothing already brought in is removed.
- **In the API and MCP.** The voyages list carries each voyage's epic and where the read stands (`jira_epics`), `POST /api/voyages/{id}/start` starts a voyage, and the MCP has `voyage_start`.
- **The Jira app** gains a read of the open epics with the permissions it already has, so Jira updates it on its own. Its updates had stopped reaching sites since the Voyages release, because of a permission check the app wasn't allowed to make; that check is gone and they reach sites again.
