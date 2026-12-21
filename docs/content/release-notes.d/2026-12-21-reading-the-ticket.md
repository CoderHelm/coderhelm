---
date: 2026-12-21
title: A run reading its ticket no longer says it runs in the cloud
short: Reading the ticket, not "cloud"
area: Your machine
link: /runs/
summary: While a run reads its ticket, its page says so and names the Mac that takes the plan and code next, instead of saying it runs in the cloud.
---

- **Reading the ticket, not the cloud.** A run's first step, reading the ticket and picking the repo, always happens on CoderHelm's servers, and the run page used to call that "Runs in CoderHelm's cloud" even when your Mac was about to take the work. Now it says **Reading the ticket**, with "Choosing a repository" while a Jira ticket's repo isn't picked (no machine is named before then), and, once the repo is picked and your Mac is ready for it, "Your Mac takes the plan and code next" (or the assignee's Mac by name). It names no place until it knows one, and says where the code goes once the plan starts. A Jira ticket whose repo is still being picked says "Choosing a repository…" instead of "/" ([#1272](https://github.com/CoderHelm/coderhelm-platform/pull/1272)).
