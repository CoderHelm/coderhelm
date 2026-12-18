---
date: 2026-12-17
title: Where work runs, for each kind of work: the cloud, the assignee's machine, or one machine of your team
short: Where work runs
area: Your machine
link: /settings/local-runs/
summary: Admins choose where each kind of work runs: CoderHelm's cloud, the assignee's machine, or one machine of the team.
---

- **One row for each kind of work.** In Settings, Local runs, **Where work runs**, an admin chooses where each kind of work runs: tickets assigned to someone, tickets nobody is assigned to, security fixes, AWS vulnerabilities, alerts, flaky tests, CI fixes and review rounds, maintenance, and Voyages items. Each runs in CoderHelm's cloud, on the assignee's machine (for kinds with an assignee), or on one machine of the team picked by person and machine name. Nothing changes until an admin chooses.
- **The owner allows it first.** Team work uses the machine owner's own Claude plan, so a machine can be picked only for the kinds its owner turned on under **Run team work here** on Your machine, with `coderhelm settings set team-work`, or in setup. It is off by default. It runs with the same sandbox, rules and checks as their own tickets, its questions go to them, and the admin who routed it is told.
- **When the machine can't take it, the cloud does.** An offline, busy or paused machine, or one without the repo, sends the run to CoderHelm's cloud, and the run page says why. Follow-ups go back to the machine that did the work.
- **For one run.** An admin or the machine's owner can pick a machine for one run on Give to CoderHelm, in the API and MCP (`where`), and on Retry. Retry now also keeps the run's assignee, and a GitHub issue's assignee now counts when they linked their GitHub account.
- **The next runner release** is needed to take team work while the owner's own tickets are off; installs update themselves.
