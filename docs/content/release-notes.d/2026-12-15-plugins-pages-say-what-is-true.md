---
date: 2026-12-15
title: The Plugins pages and the audit log say what is true
area: Settings
link: /plugins/
summary: The Plugins pages and the audit log show what really happened, and the log covers the whole team.
---

- **The audit log opens whatever the plugins switch.** It is the team's whole log: plugin steps, local runs on people's machines (machines connected and removed, runs offered, claimed, finished or moved to the cloud), agent decisions, setup runs and billing. It no longer says "Plugins are not turned on" and no longer hides local run lines, which **Settings**, **Local runs** points to.
- **"Off" only when plugins are off.** Plugins and Review say plugins are off only when the server says so, and who can turn them on: CoderHelm support on the hosted service, the install's owner on a self-hosted install, who gets a **Turn plugins on** button. A check that fails shows **Try again** instead.
- **A closed page names its permission.** Someone without access is told the permission the page needs (for example **Read the audit log**) and that an owner or admin can give it with a custom role in **Settings**, **Members and roles**.
